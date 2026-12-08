import { normalizarCodigoTienda, etiquetaTienda, esCentralAdmin } from '../constants/sucursales.js';
import { normalizarRol } from './roles.js';

/** La cuenta oculta del administrador principal no entra con PIN. */
function esAdminPrincipalOculto(user) {
  return user?.es_admin_principal === true;
}

export function sucursalUsuario(user) {
  const s = user?.sucursal_id;
  return s ? normalizarCodigoTienda(s) : null;
}

/** Roles de personal de Central (reloj / asistencia en cualquier sucursal). */
export const ROLES_PERSONAL_CENTRAL = ['Administrador', 'Auditor', 'Técnico', 'Repartidor'];

/**
 * Personal de Central de administración:
 * - asignado a MAIN, o
 * - rol de central (Auditor / Técnico / Repartidor / Administrador).
 * Gerente de piso NO entra aquí (sigue ligado a su tienda en el checador).
 */
export function esPersonalCentralAdmin(user) {
  if (esCentralAdmin(sucursalUsuario(user))) return true;
  const r = normalizarRol(user?.rol);
  return ROLES_PERSONAL_CENTRAL.includes(r);
}

/** Puede marcar asistencia en el checador de cualquier sucursal. */
export function puedeMarcarAsistenciaCualquierSucursal(user) {
  return esPersonalCentralAdmin(user);
}

/** Solo Administrador: sin anclaje a sucursal ni a dispositivo en el login. */
export function esAdministradorSinAnclaje(rol) {
  return normalizarRol(rol) === 'Administrador';
}

/** Empleado dado de alta (activo !== false). Sin columna = se trata como activo. */
export function usuarioEstaActivo(user) {
  if (!user) return false;
  return user.activo !== false;
}

function rechazarSiInactivo(user) {
  if (!user) return { user: null, error: null };
  if (!usuarioEstaActivo(user)) {
    return { user: null, error: 'Este usuario está dado de baja. Pide al administrador reactivarlo.' };
  }
  return { user, error: null };
}

/** Usuario sin sucursal asignada (filas antiguas) puede entrar en cualquier tienda. */
export function usuarioCoincideSucursal(user, sucursalActiva) {
  if (esAdministradorSinAnclaje(user?.rol)) return true;
  const asignada = sucursalUsuario(user);
  if (!asignada) return true;
  return asignada === normalizarCodigoTienda(sucursalActiva);
}

export function mensajePinSucursalIncorrecta(sucursalActiva, sucursalReal) {
  if (sucursalReal) {
    return `Este PIN pertenece a ${etiquetaTienda(sucursalReal)}, no a ${etiquetaTienda(sucursalActiva)}. Cambia la tienda de la caja o pide al admin mover tu usuario.`;
  }
  return `PIN no válido para la tienda ${etiquetaTienda(sucursalActiva)}. Verifica que el empleado esté dado de alta en esta sucursal.`;
}

function faltaColumnaSucursal(error) {
  const msg = String(error?.message || '').toLowerCase();
  return msg.includes('sucursal_id') && msg.includes('does not exist');
}

/** Si hay varios admins con el mismo PIN, prioriza la tienda actual, luego MAIN. */
function elegirAdministradorPorPin(admins, sucursalActiva) {
  if (!admins?.length) return null;
  if (admins.length === 1) return admins[0];
  const suc = normalizarCodigoTienda(sucursalActiva);
  const enTienda = admins.find((u) => sucursalUsuario(u) === suc);
  if (enTienda) return enTienda;
  const main = admins.find((u) => sucursalUsuario(u) === 'MAIN');
  if (main) return main;
  const sinSuc = admins.find((u) => !sucursalUsuario(u));
  if (sinSuc) return sinSuc;
  return admins[0];
}

function mensajeErrorConsultaUsuarios(error) {
  const msg = String(error?.message || error || '');
  const low = msg.toLowerCase();
  // Disk IO / timeouts de Supabase: el login falla aunque el PIN sea correcto.
  if (
    low.includes('timeout')
    || low.includes('57014')
    || low.includes('statement timeout')
    || low.includes('cloudflare')
    || low.includes('502')
    || low.includes('503')
    || low.includes('fetch failed')
    || low.includes('network')
    || low.includes('failed to fetch')
  ) {
    return (
      'No se pudo consultar usuarios (Supabase lento o Disk IO agotado). '
      + 'Espera unos minutos o sube el plan / deja que se recargue el presupuesto de disco, e intenta de nuevo.'
    );
  }
  return msg || 'Error al consultar usuarios.';
}

/** true si PostgREST se quejó por 0 o N filas con Accept object (maybeSingle/single). */
function errorFilasAmbiguas(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return code === 'PGRST116' || msg.includes('multiple') || msg.includes('0 rows');
}

/**
 * Busca usuario por PIN.
 * - Empleados fijos (cajero, etc.): solo en la sucursal de la caja.
 * - Administrador: PIN válido desde cualquier tienda o dispositivo (sin anclaje).
 * - opts.aceptarPersonalCentral: personal de MAIN también válido (reloj empleados).
 * - opts.aceptarCualquierSucursal: el PIN de un empleado de otra tienda también vale
 *   (el administrador corrige sus entradas y salidas).
 */
export async function buscarUsuarioPorPinYSucursal(supabase, pin, sucursalActiva, opts = {}) {
  // PIN se valida en el servidor (cookie de sesión). No consultar `usuarios.pin` desde el browser.
  const p = String(pin || '').trim();
  if (!p) return { user: null, error: null };
  const suc = normalizarCodigoTienda(sucursalActiva);
  try {
    const { loginConPinServidor, resolverPinServidor } = await import('./serverAuth.js');
    // Login principal: crea sesión. Otras llamadas con sesión ya abierta usan resolve-pin.
    const usarLogin = opts.forzarLoginServidor !== false && !opts.soloResolver;
    const result = usarLogin
      ? await loginConPinServidor(p, suc)
      : await resolverPinServidor(p, suc, { requireSession: opts.requireSession !== false });
    if (result.error) return { user: null, error: result.error };
    if (!result.user) return { user: null, error: null };
    if (esAdminPrincipalOculto(result.user)) {
      return { user: null, error: 'PIN incorrecto.' };
    }
    const r = rechazarSiInactivo(result.user);
    if (r.error) return r;
    // Compat flags opcionales (reloj / corrección de marcajes) — el servidor ya filtró admin/tienda.
    if (opts.aceptarPersonalCentral && esPersonalCentralAdmin(r.user)) {
      return { user: r.user, error: null, personalCentral: true };
    }
    return { user: r.user, error: null };
  } catch (error) {
    return {
      user: null,
      error:
        error instanceof Error
          ? error.message
          : 'No se pudo validar el PIN en el servidor.',
    };
  }
}

function nombreComparable(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * PIN del Panel RT (tabla repartidores). No es el PIN de Usuarios.
 * En MAIN abre la sesión del repartidor con el mismo nombre, o una sesión de recolector.
 */
export async function usuarioDesdePinRecolector(supabase, pin) {
  if (!supabase) return { user: null, error: 'Sin conexión a Supabase.' };
  const p = String(pin || '').trim();
  if (!p) return { user: null, error: null };
  const { data, error } = await supabase.from('repartidores').select('id, nombre, pin, activo');
  if (error) return { user: null, error: mensajeErrorConsultaUsuarios(error) };
  const hits = (data || []).filter((r) => r && r.activo !== false && String(r.pin ?? '').trim() === p);
  if (!hits.length) return { user: null, error: null };
  if (hits.length > 1) {
    return { user: null, error: 'Ese PIN de recolector está repetido en Panel RT. Deja uno solo.' };
  }
  const rep = hits[0];
  const nombre = nombreComparable(rep.nombre);
  const { data: usuarios, error: errorUsers } = await supabase
    .from('usuarios')
    .select('*')
    .eq('rol', 'Repartidor')
    .limit(50);
  if (errorUsers) return { user: null, error: mensajeErrorConsultaUsuarios(errorUsers) };
  const ligado = (usuarios || []).find((u) => (
    usuarioEstaActivo(u)
    && !esAdminPrincipalOculto(u)
    && nombreComparable(u.nombre) === nombre
  ));
  if (ligado) return { user: ligado, error: null, recolectorId: rep.id };
  return {
    user: {
      id: `rt:${rep.id}`,
      nombre: rep.nombre,
      rol: 'Repartidor',
      sucursal_id: 'MAIN',
      activo: true,
      repartidor_id: rep.id,
      es_recolector_rt: true,
    },
    error: null,
    recolectorId: rep.id,
  };
}

/** True si el PIN ya lo usa un empleado fijo de esa sucursal. */
export async function pinUsuarioOcupadoEnSucursal(supabase, pin, sucursalActiva, { excluirUsuarioId } = {}) {
  const p = String(pin || '').trim();
  if (!p) return { ocupado: false };
  const suc = normalizarCodigoTienda(sucursalActiva);
  try {
    const { resolverPinServidor } = await import('./serverAuth.js');
    const r = await resolverPinServidor(p, suc, { requireSession: true });
    if (!r.user) return { ocupado: false };
    if (excluirUsuarioId && String(r.user.id) === String(excluirUsuarioId)) {
      return { ocupado: false };
    }
    if (normalizarCodigoTienda(r.user.sucursal_id) !== suc) return { ocupado: false };
    return { ocupado: true, usuario: { id: r.user.id, nombre: r.user.nombre, sucursal_id: r.user.sucursal_id } };
  } catch (error) {
    return {
      ocupado: false,
      error: error instanceof Error ? error.message : 'No se pudo verificar el PIN.',
    };
  }
}

/** Carga un usuario activo por id (p. ej. tras desbloqueo biométrico). */
export async function buscarUsuarioPorId(supabase, userId) {
  if (!supabase) return { user: null, error: 'Sin conexión a Supabase.' };
  const id = String(userId || '').trim();
  if (!id) return { user: null, error: 'Usuario inválido.' };
  const { data, error } = await supabase.from('usuarios').select('*').eq('id', id).maybeSingle();
  if (error) return { user: null, error: error.message };
  if (!data) return { user: null, error: 'Usuario no encontrado.' };
  return rechazarSiInactivo(data);
}

