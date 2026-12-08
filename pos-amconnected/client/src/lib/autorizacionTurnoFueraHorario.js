import { normalizarCodigoTienda } from '../constants/sucursales.js';
import { rolSistemaEfectivo } from './roles.js';
import { normalizarPinComparacion } from './cubreTurno.js';
import { usuarioEstaActivo } from './usuariosAuth.js';

export const LS_AUTORIZACION_TURNO_FH = 'pos3b_autorizacion_turno_fh';
export const DURACION_AUTORIZACION_TURNO_MS = 8 * 60 * 60 * 1000;

export const AVISO_FALTA_AUTORIZACION_TURNO_FH =
  'Ejecuta supabase/fix_autorizacion_turno_fuera_horario.sql para autorizar entrada fuera de horario desde el panel admin (nube).';

/** Roles que pueden autorizar entrada fuera de horario (login / checador). */
export function rolPuedeAutorizarFueraHorario(rol) {
  const r = rolSistemaEfectivo(rol);
  return r === 'Administrador' || r === 'Gerente';
}

function claveAutorizacion(usuarioId, sucursal) {
  return `${String(usuarioId)}|${normalizarCodigoTienda(sucursal)}`;
}

function limpiarExpiradas(lista, ahora = Date.now()) {
  return (lista || []).filter((a) => a.expiraEn > ahora);
}

export function leerAutorizacionesTurnoFueraHorario() {
  try {
    const raw = localStorage.getItem(LS_AUTORIZACION_TURNO_FH);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const vigentes = limpiarExpiradas(list);
    if (vigentes.length !== list.length) {
      localStorage.setItem(LS_AUTORIZACION_TURNO_FH, JSON.stringify(vigentes));
    }
    return vigentes;
  } catch {
    return [];
  }
}

function escribirAutorizacionesLocal(lista) {
  localStorage.setItem(LS_AUTORIZACION_TURNO_FH, JSON.stringify(limpiarExpiradas(lista)));
}

function upsertLocal(entry) {
  if (!entry?.clave) return;
  const next = [
    ...leerAutorizacionesTurnoFueraHorario().filter((a) => a.clave !== entry.clave),
    entry,
  ];
  escribirAutorizacionesLocal(next);
}

function quitarLocal(usuarioId, sucursal) {
  const clave = claveAutorizacion(usuarioId, sucursal);
  const next = leerAutorizacionesTurnoFueraHorario().filter((a) => a.clave !== clave);
  escribirAutorizacionesLocal(next);
}

export function tieneAutorizacionFueraHorario(user, sucursal, date = new Date()) {
  if (!user?.id || !sucursal) return false;
  const clave = claveAutorizacion(user.id, sucursal);
  const ahora = date.getTime();
  return leerAutorizacionesTurnoFueraHorario().some((a) => a.clave === clave && a.expiraEn > ahora);
}

/**
 * Otorga autorización vía API del host (service role).
 * Requiere adminPin; ya no escribe con la anon key del browser.
 */
export async function otorgarAutorizacionFueraHorario({
  usuarioId,
  sucursal,
  admin,
  adminPin,
  duracionMs = DURACION_AUTORIZACION_TURNO_MS,
  supabase: _supabaseIgnored = null,
} = {}) {
  if (!usuarioId || !sucursal) return null;
  const pin = String(adminPin || '').trim();
  if (!pin) return null;

  const { autorizacionTurnoFhActionServidor } = await import('./serverAuth.js');
  const res = await autorizacionTurnoFhActionServidor('grant', {
    usuarioId: String(usuarioId),
    sucursalId: normalizarCodigoTienda(sucursal),
    adminPin: pin,
    duracionMs,
  });
  if (!res.ok || !res.entry) {
    console.warn('autorizacion turno FH:', res.error || 'falló');
    return null;
  }
  upsertLocal(res.entry);
  return res.entry;
}

export function revocarAutorizacionFueraHorario(usuarioId, sucursal) {
  quitarLocal(usuarioId, sucursal);
}

/** Revoca en local + servidor (sesión admin/gerente). */
export async function revocarAutorizacionFueraHorarioNube(_supabase, usuarioId, sucursal) {
  revocarAutorizacionFueraHorario(usuarioId, sucursal);
  if (!usuarioId || !sucursal) return { ok: true };
  const { autorizacionTurnoFhActionServidor } = await import('./serverAuth.js');
  const res = await autorizacionTurnoFhActionServidor('revoke', {
    usuarioId: String(usuarioId),
    sucursalId: normalizarCodigoTienda(sucursal),
  });
  if (!res.ok) return { ok: false, error: res.error || 'No se pudo revocar.' };
  return { ok: true, aviso: res.aviso || null };
}

/**
 * Trae autorización vigente del servidor al local (antes de validar login).
 * Requiere sesión del empleado (o admin). No lee la tabla con anon key.
 */
export async function sincronizarAutorizacionFueraHorarioDesdeNube(
  _supabase,
  usuarioId,
  sucursal,
) {
  if (!usuarioId || !sucursal) return { ok: true, vigente: false };
  const sid = normalizarCodigoTienda(sucursal);
  try {
    const { autorizacionTurnoFhActionServidor } = await import('./serverAuth.js');
    const res = await autorizacionTurnoFhActionServidor('sync', {
      usuarioId: String(usuarioId),
      sucursalId: sid,
    });
    if (!res.ok) {
      // Sin sesión (p. ej. biometría) no confiar en grants locales huérfanos de nube.
      if (res.status === 401 || res.status === 403) {
        return { ok: true, vigente: false };
      }
      return { ok: false, error: res.error || 'Error al sincronizar.', vigente: false };
    }
    if (res.aviso && !res.vigente) {
      return { ok: true, vigente: false, aviso: AVISO_FALTA_AUTORIZACION_TURNO_FH };
    }
    if (res.vigente && res.entry) {
      upsertLocal(res.entry);
      return { ok: true, vigente: true, entry: res.entry };
    }
    // Servidor confirma que no hay grant: quita caché local (revocación remota).
    quitarLocal(usuarioId, sid);
    return { ok: true, vigente: false };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error al sincronizar.',
      vigente: false,
    };
  }
}

/** Lista autorizaciones vigentes (panel admin) vía servidor. */
export async function listarAutorizacionesFueraHorarioVigentes(_supabase, { sucursal = null } = {}) {
  const { autorizacionTurnoFhActionServidor } = await import('./serverAuth.js');
  const res = await autorizacionTurnoFhActionServidor('list', {
    sucursalId: sucursal ? normalizarCodigoTienda(sucursal) : undefined,
  });
  if (!res.ok) {
    return { ok: false, data: [], error: res.error || 'No autorizado.' };
  }
  return {
    ok: true,
    data: res.data || [],
    aviso: res.aviso ? AVISO_FALTA_AUTORIZACION_TURNO_FH : null,
  };
}

/**
 * Busca administrador/gerente por PIN (vía resolve-pin con sesión, o grant server).
 * Para otorgar FH preferir pasar adminPin a otorgarAutorizacionFueraHorario.
 */
export async function verificarPinAdministradorGlobal(supabase, pin) {
  if (!supabase) return { ok: false, error: 'Sin conexión a Supabase.' };
  const p = normalizarPinComparacion(pin);
  if (!p) return { ok: false, error: 'Indica el PIN del administrador.' };

  const variantes = new Set([p]);
  if (/^\d+$/.test(p)) {
    const sinCeros = p.replace(/^0+/, '') || '0';
    variantes.add(sinCeros);
    if (p.length < 6) variantes.add(p.padStart(4, '0'));
  }

  let lista = [];
  let lastError = null;
  for (const candidato of variantes) {
    try {
      const { resolverPinServidor } = await import('./serverAuth.js');
      const r = await resolverPinServidor(candidato, 'MAIN');
      if (r.error && !r.user) {
        lastError = { message: r.error };
        continue;
      }
      if (r.user) {
        lista = [r.user];
        break;
      }
    } catch (error) {
      lastError = { message: error instanceof Error ? error.message : 'Error' };
    }
  }

  if (lastError && !lista.length) return { ok: false, error: lastError.message };

  const activos = lista.filter(usuarioEstaActivo);
  if (!activos.length) {
    if (lista.length) return { ok: false, error: 'Ese usuario está dado de baja.' };
    return { ok: false, error: 'PIN incorrecto.' };
  }

  const autorizadores = activos.filter(
    (u) => rolPuedeAutorizarFueraHorario(u.rol) || u.es_admin_principal === true,
  );
  if (!autorizadores.length) {
    return {
      ok: false,
      error:
        'Solo un administrador o gerente puede autorizar la entrada. Verifica que tu usuario tenga ese rol.',
    };
  }
  const admin =
    autorizadores.find((u) => u.es_admin_principal === true) ||
    autorizadores.find((u) => rolSistemaEfectivo(u.rol) === 'Administrador') ||
    autorizadores[0];
  return { ok: true, user: admin, nombre: admin.nombre };
}

export function etiquetaAutorizacionActiva(user, sucursal) {
  if (!tieneAutorizacionFueraHorario(user, sucursal)) return null;
  const clave = claveAutorizacion(user.id, sucursal);
  const entry = leerAutorizacionesTurnoFueraHorario().find((a) => a.clave === clave);
  if (!entry) return null;
  const restante = Math.max(0, entry.expiraEn - Date.now());
  const horas = Math.floor(restante / (60 * 60 * 1000));
  const mins = Math.floor((restante % (60 * 60 * 1000)) / (60 * 1000));
  const vigencia = horas > 0 ? `${horas} h ${mins} min` : `${mins} min`;
  return `Entrada autorizada por ${entry.adminNombre} (vigente ${vigencia} más)`;
}
