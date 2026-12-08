/**
 * Socio 3B (externos): renta, moneda virtual 60/40, cortes por cliente.
 * Sucursal sintética CE-{slug} aísla Corte Virtual/Garage sin mezclar con tiendas 3B.
 */
import { hoyYmdNogales } from './corteCaja.js';
import { registrarEgresoContVirtual } from './contVirtualEgresos.js';
import { registrarIngresoContVirtual } from './contVirtualIngresos.js';
import { secureFrom } from './secureTable.js';

export const AVISO_FALTA_CLIENTES_MAQUINAS =
  'Ejecuta supabase/fix_clientes_maquinas.sql en Supabase para habilitar Socio 3B.';

export const PREFIJO_SUCURSAL_CLIENTE = 'CE-';

const LS_CLIENTES = 'pos3b_clientes_maquinas';
const LS_MONEDA = 'pos3b_clientes_maquinas_moneda';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function faltaTabla(error) {
  const msg = String(error?.message || '').toLowerCase();
  return (
    error?.code === '42P01' ||
    msg.includes('clientes_maquinas') ||
    (msg.includes('schema cache') && msg.includes('clientes_maquinas'))
  );
}

function leerLocalClientes() {
  try {
    const j = JSON.parse(localStorage.getItem(LS_CLIENTES) || '[]');
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

function guardarLocalClientes(lista) {
  localStorage.setItem(LS_CLIENTES, JSON.stringify(lista || []));
}

function leerLocalMoneda() {
  try {
    const j = JSON.parse(localStorage.getItem(LS_MONEDA) || '[]');
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

function guardarLocalMoneda(lista) {
  localStorage.setItem(LS_MONEDA, JSON.stringify(lista || []));
}

export function slugClienteMaquinas(nombre) {
  return String(nombre || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'cliente';
}

/** Código de sucursal sintético para aislar cortes del cliente. */
export function codigoSucursalClienteMaquinas(cliente) {
  const slug = String(cliente?.slug || slugClienteMaquinas(cliente?.nombre || '')).toUpperCase();
  return `${PREFIJO_SUCURSAL_CLIENTE}${slug}`.slice(0, 40);
}

export function esSucursalClienteMaquinas(codigo) {
  return String(codigo || '').toUpperCase().startsWith(PREFIJO_SUCURSAL_CLIENTE);
}

export function slugDesdeSucursalCliente(codigo) {
  const c = String(codigo || '').toUpperCase();
  if (!c.startsWith(PREFIJO_SUCURSAL_CLIENTE)) return '';
  return c.slice(PREFIJO_SUCURSAL_CLIENTE.length).toLowerCase();
}

/**
 * Moneda virtual:
 * base 10000 → −15% = 8500 → empresa 60% (5100) + cliente 40% (3400).
 */
export function calcularMonedaVirtualCliente({
  montoBase = 10000,
  pctDescuento = 0.15,
  pctEmpresa = 0.6,
  pctCliente = 0.4,
} = {}) {
  const base = round2(montoBase);
  const desc = Number(pctDescuento) || 0;
  const pe = Number(pctEmpresa) || 0;
  const pc = Number(pctCliente) || 0;
  const tras = round2(base * (1 - desc));
  const empresa = round2(tras * pe);
  const cliente = round2(tras * pc);
  return {
    monto_base: base,
    pct_descuento: desc,
    pct_empresa: pe,
    pct_cliente: pc,
    tras_descuento: tras,
    monto_empresa: empresa,
    monto_cliente: cliente,
  };
}

/**
 * Desglose Socio 3B en cada recolección (ticket + IE).
 * - Virtual: recolección → −15% → Socio 40% / Ganancia 60%
 * - Garage: recolección (+ anterior) → Socio 40% / Ganancia 60% (sin −15%)
 * A IE Virtual solo va la ganancia 60% (no gastos ni el pago 40% del socio).
 */
export function calcularPagoClienteRecoleccion({
  modulo = 'virtual',
  venta = 0,
  recoleccion = 0,
  recoleccionAnterior = 0,
  pctDescuento = 0.15,
  pctCliente = 0.4,
  pctEmpresa = 0.6,
} = {}) {
  const mod = String(modulo || 'virtual').toLowerCase();
  const esGarage = mod === 'garage';
  const ventaN = round2(venta);
  const recN = round2(recoleccion);
  const antN = esGarage ? round2(recoleccionAnterior) : 0;
  const pc = Number(pctCliente) || 0.4;
  const pe = Number(pctEmpresa) > 0 ? Number(pctEmpresa) : Math.max(0, round2(1 - pc));
  // Garage no aplica descuento 15%; Virtual sí.
  const desc = esGarage ? 0 : (Number(pctDescuento) > 0 ? Number(pctDescuento) : 0.15);

  const recBase = recN > 0 || antN > 0 ? recN : ventaN;
  const base = round2(recBase + antN);
  const descuentoMonto = round2(base * desc);
  const trasDescuento = round2(base - descuentoMonto);
  const pago = round2(trasDescuento * pc);
  const ganancia = round2(trasDescuento * pe);
  const ieDestino = esGarage ? 'IE VIRTUAL · Garage' : 'IE VIRTUAL';

  const partesFormula = [];
  if (antN > 0) {
    partesFormula.push(`Rec ${fmtMonedaCliente(recBase)} + ant ${fmtMonedaCliente(antN)}`);
  } else {
    partesFormula.push(fmtMonedaCliente(base));
  }
  if (desc > 0) partesFormula.push(`−${Math.round(desc * 100)}%`);
  partesFormula.push(`→ Ganancia 60% ${fmtMonedaCliente(ganancia)} a ${ieDestino} (sin gastos ni 40% socio)`);

  return {
    modulo: esGarage ? 'garage' : 'virtual',
    base,
    base_etiqueta: antN > 0 ? 'Total (actual + anterior)' : 'Recolección',
    recoleccion_actual: recBase,
    recoleccion_anterior: antN,
    pct_descuento: desc,
    descuento_monto: descuentoMonto,
    tras_descuento: trasDescuento,
    gastos: 0,
    tras_gastos: trasDescuento,
    base_reparto: trasDescuento,
    pct_cliente: pc,
    pct_empresa: pe,
    pago_cliente: pago,
    ganancia_empresa: ganancia,
    ie_destino: ieDestino,
    ie_solo_ganancia_60: true,
    formula: partesFormula.join(' '),
  };
}

/** Patch de detalle de cierre: IE solo registra la ganancia 60%. */
export function patchDetalleIeSoloGanancia60(pago) {
  const ganancia = round2(pago?.ganancia_empresa);
  return {
    recoleccion_contabilidad: ganancia,
    formula_recoleccion_ie: 'socio_3b_ganancia_60',
    ie_ingreso_solo_ganancia_60: true,
    ie_ganancia_60: ganancia,
    gastos_deducidos_en_ie: false,
  };
}

/**
 * Pie del ticket Socio 3B (referencia del reparto).
 * A IE Virtual solo entra la ganancia 60%; no se registra el 40% ni gastos.
 */
export function htmlBloquePagoClienteTicket(pago) {
  if (!pago || !(Number(pago.pago_cliente) > 0 || Number(pago.base) > 0 || Number(pago.ganancia_empresa) > 0)) return '';
  const pct = Math.round((Number(pago.pct_cliente) || 0.4) * 100);
  const pctEmp = Math.round((Number(pago.pct_empresa) || 0.6) * 100);
  const descPct = Math.round((Number(pago.pct_descuento) || 0) * 100);
  const tieneDescuento = Number(pago.pct_descuento) > 0 || Number(pago.descuento_monto) > 0;
  const esGarage = String(pago.modulo || '').toLowerCase() === 'garage';
  const ieDestino = pago.ie_destino || (esGarage ? 'IE VIRTUAL · Garage' : 'IE VIRTUAL');
  const antGarage = round2(pago.recoleccion_anterior);
  const recGarage = round2(
    pago.recoleccion_actual != null ? pago.recoleccion_actual : round2((pago.base || 0) - antGarage),
  );
  const baseReparto = round2(pago.base_reparto != null ? pago.base_reparto : pago.tras_descuento);
  const cabecera =
    esGarage && antGarage > 0
      ? `
      <tr><td>Recolección (turno)</td><td class="r"><strong>${fmtMonedaCliente(recGarage)}</strong></td></tr>
      <tr><td>+ Recolección anterior</td><td class="r"><strong>${fmtMonedaCliente(antGarage)}</strong></td></tr>
      <tr><td>Total recolección</td><td class="r"><strong>${fmtMonedaCliente(pago.base)}</strong></td></tr>`
      : `
      <tr><td>Recolección</td><td class="r"><strong>${fmtMonedaCliente(pago.base)}</strong></td></tr>`;

  const lineasDesc = tieneDescuento
    ? `
      <tr><td>Descuento ${descPct}%</td><td class="r">${fmtMonedaCliente(pago.descuento_monto ?? 0)}</td></tr>
      <tr><td>Rec con descuento</td><td class="r"><strong>${fmtMonedaCliente(pago.tras_descuento)}</strong></td></tr>`
    : '';

  const lineas = `
      ${cabecera}
      ${lineasDesc}
      <tr><td>Base reparto</td><td class="r"><strong>${fmtMonedaCliente(baseReparto)}</strong></td></tr>
      <tr><td>Socio 3B ${pct}% (no va a IE)</td><td class="r">${fmtMonedaCliente(pago.pago_cliente)}</td></tr>
      <tr><td>Ganancia ${pctEmp}% → IE</td><td class="r"><strong>${fmtMonedaCliente(pago.ganancia_empresa)}</strong></td></tr>`;

  return `
    <div class="sep"></div>
    <div style="border:3px solid #1d4ed8;padding:10px 8px;background:#eff6ff;margin:10px 0">
      <p style="margin:0 0 8px;font-size:12px;font-weight:900;color:#1d4ed8;text-align:center">DESGLOSE SOCIO 3B</p>
      <table style="margin:0">${lineas}</table>
      <p style="margin:8px 0 0;font-size:10px;font-weight:700;color:#334155;text-align:center">
        Solo ganancia ${pctEmp}% → ${escHtml(ieDestino)} · sin gastos ni pago 40%
      </p>
    </div>
    <div style="margin:18px 8px 6px;text-align:center">
      <div style="border-bottom:2px solid #000;height:36px;margin:0 12px"></div>
      <p style="margin:6px 0 0;font-size:11px;font-weight:800">Firma del socio</p>
      <p style="margin:2px 0 0;font-size:9px;color:#475569">Al recolectar · Socio 3B ${pct}%</p>
    </div>`;
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Antes registraba el 40% como egreso en IE.
 * Socio 3B: a IE solo va la ganancia 60% como ingreso de la recolección; no se registra el 40%.
 */
export async function registrarPagoClienteRecoleccionIe(_supabase, {
  pago,
} = {}) {
  // No crear egreso del 40%: IE solo usa ganancia_empresa vía recoleccion_contabilidad.
  return {
    ok: true,
    skipped: true,
    reason: 'ie_solo_ganancia_60',
    ganancia_ie: round2(pago?.ganancia_empresa),
  };
}

export function fmtMonedaCliente(n) {
  return `$${round2(n).toFixed(2)}`;
}

const COLS_CLIENTE_SIN_PIN =
  'id, slug, nombre, negocio, contacto, telefono, notas, activo, moneda_base, pct_descuento, pct_empresa, pct_cliente, usuario_id, created_at, updated_at';

function sinPinAcceso(row) {
  if (!row || typeof row !== 'object') return row;
  const { pin_acceso, ...rest } = row;
  return {
    ...rest,
    tiene_pin_acceso: Boolean(pin_acceso) || row.tiene_pin_acceso === true,
    pin_acceso: undefined,
  };
}

export async function listarClientesMaquinas(supabase, { soloActivos = true } = {}) {
  if (!supabase) {
    let lista = leerLocalClientes().map(sinPinAcceso);
    if (soloActivos) lista = lista.filter((c) => c.activo !== false);
    return { data: lista.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')) };
  }

  let q = secureFrom('clientes_maquinas')
    .select(COLS_CLIENTE_SIN_PIN)
    .order('nombre', { ascending: true });
  if (soloActivos) q = q.eq('activo', true);
  const { data, error } = await q;
  if (error) {
    if (faltaTabla(error)) {
      let lista = leerLocalClientes().map(sinPinAcceso);
      if (soloActivos) lista = lista.filter((c) => c.activo !== false);
      return { data: lista, aviso: AVISO_FALTA_CLIENTES_MAQUINAS };
    }
    // Fallback si faltan columnas opcionales: select * y strip.
    const r2 = await secureFrom('clientes_maquinas').select('*').order('nombre', { ascending: true });
    if (!r2.error) {
      let lista = (r2.data || []).map(sinPinAcceso);
      if (soloActivos) lista = lista.filter((c) => c.activo !== false);
      return { data: lista };
    }
    return { data: [], error: error.message };
  }
  return { data: (data || []).map(sinPinAcceso) };
}

export async function obtenerClienteMaquinas(supabase, idOrSlug) {
  const key = String(idOrSlug || '').trim();
  if (!key) return { data: null, error: 'Cliente inválido.' };
  if (!supabase) {
    const lista = leerLocalClientes();
    const found = lista.find((c) => String(c.id) === key || String(c.slug) === key.toLowerCase());
    return { data: found || null };
  }
  let q = secureFrom('clientes_maquinas').select(COLS_CLIENTE_SIN_PIN);
  q = key.includes('-') && key.length < 40 && !key.includes(' ')
    ? q.or(`id.eq.${key},slug.eq.${key.toLowerCase()}`)
    : q.eq('id', key);
  const { data, error } = await q.maybeSingle?.() ? await q.limit(1).maybeSingle() : await q.limit(1).single();
  if (error) {
    if (faltaTabla(error)) {
      const lista = leerLocalClientes().map(sinPinAcceso);
      return { data: lista.find((c) => String(c.id) === key || c.slug === key.toLowerCase()) || null, aviso: AVISO_FALTA_CLIENTES_MAQUINAS };
    }
    // fallback: by slug (strip pin)
    const bySlug = await secureFrom('clientes_maquinas').select('*').eq('slug', key.toLowerCase()).maybeSingle();
    if (!bySlug.error) return { data: sinPinAcceso(bySlug.data) };
    return { data: null, error: error.message };
  }
  return { data: data ? sinPinAcceso(data) : null };
}

export async function crearClienteMaquinas(supabase, row = {}) {
  const nombre = String(row.nombre || '').trim();
  if (!nombre) return { ok: false, error: 'Indica el nombre del cliente.' };
  let slug = slugClienteMaquinas(row.slug || nombre);
  const payload = {
    slug,
    nombre,
    negocio: String(row.negocio || '').trim() || null,
    contacto: String(row.contacto || '').trim() || null,
    telefono: String(row.telefono || '').trim() || null,
    notas: String(row.notas || '').trim() || null,
    activo: row.activo !== false,
    moneda_base: round2(row.moneda_base ?? 10000),
    pct_descuento: Number(row.pct_descuento ?? 0.15),
    pct_empresa: Number(row.pct_empresa ?? 0.6),
    pct_cliente: Number(row.pct_cliente ?? 0.4),
  };

  // Offline / sin Supabase: solo local (sin PIN).
  if (!supabase) {
    const lista = leerLocalClientes();
    if (lista.some((c) => c.slug === slug)) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    const item = {
      ...payload,
      slug,
      id: `local-${Date.now()}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    lista.push(item);
    guardarLocalClientes(lista);
    return { ok: true, data: sinPinAcceso(item), soloLocal: true, aviso: AVISO_FALTA_CLIENTES_MAQUINAS };
  }

  // Escrituras privilegiadas solo en servidor (admin principal).
  try {
    const { clientesMaquinasActionServidor } = await import('./serverAuth.js');
    const r = await clientesMaquinasActionServidor('create', { payload });
    if (!r.ok) {
      if (/tabla|does not exist|schema cache/i.test(String(r.error || ''))) {
        const lista = leerLocalClientes();
        const item = {
          ...payload,
          id: `local-${Date.now()}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        lista.push(item);
        guardarLocalClientes(lista);
        return { ok: true, data: sinPinAcceso(item), soloLocal: true, aviso: AVISO_FALTA_CLIENTES_MAQUINAS };
      }
      return { ok: false, error: r.error || 'No autorizado.' };
    }
    return { ok: true, data: sinPinAcceso(r.cliente) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo crear el socio.',
    };
  }
}

export async function actualizarClienteMaquinas(supabase, id, patch = {}) {
  if (!id) return { ok: false, error: 'Cliente inválido.' };
  // Nunca enviar PIN ni usuario_id desde el browser.
  const { pin_acceso: _p, usuario_id: _u, id: _i, ...rest } = patch || {};
  const clean = { ...rest };
  if (clean.nombre != null) clean.nombre = String(clean.nombre).trim();

  if (!supabase || String(id).startsWith('local-')) {
    const lista = leerLocalClientes().map((c) =>
      String(c.id) === String(id) ? { ...c, ...clean, updated_at: new Date().toISOString() } : c,
    );
    guardarLocalClientes(lista);
    return { ok: true, data: sinPinAcceso(lista.find((c) => String(c.id) === String(id))) };
  }

  try {
    const { clientesMaquinasActionServidor } = await import('./serverAuth.js');
    const r = await clientesMaquinasActionServidor('update', { id, patch: clean });
    if (!r.ok) return { ok: false, error: r.error || 'No autorizado.' };
    return { ok: true, data: sinPinAcceso(r.cliente) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo actualizar el socio.',
    };
  }
}

/** Baja lógica del cliente (activo=false). Opcionalmente desactiva el usuario vinculado. */
export async function eliminarClienteMaquinas(supabase, cliente, { desactivarUsuario = true } = {}) {
  if (!cliente?.id) return { ok: false, error: 'Cliente inválido.' };
  const id = cliente.id;

  if (!supabase || String(id).startsWith('local-')) {
    const lista = leerLocalClientes().map((c) =>
      String(c.id) === String(id)
        ? { ...c, activo: false, updated_at: new Date().toISOString() }
        : c,
    );
    guardarLocalClientes(lista);
    return {
      ok: true,
      data: sinPinAcceso(lista.find((c) => String(c.id) === String(id))),
      aviso: !supabase ? AVISO_FALTA_CLIENTES_MAQUINAS : null,
    };
  }

  try {
    const { clientesMaquinasActionServidor } = await import('./serverAuth.js');
    const r = await clientesMaquinasActionServidor('delete', {
      id,
      desactivarUsuario: desactivarUsuario !== false,
    });
    if (!r.ok) {
      if (/tabla|does not exist|schema cache/i.test(String(r.error || ''))) {
        const lista = leerLocalClientes().map((c) =>
          String(c.id) === String(id) ? { ...c, activo: false, updated_at: new Date().toISOString() } : c,
        );
        guardarLocalClientes(lista);
        return {
          ok: true,
          data: sinPinAcceso(lista.find((c) => String(c.id) === String(id))),
          aviso: AVISO_FALTA_CLIENTES_MAQUINAS,
        };
      }
      return { ok: false, error: r.error || 'No autorizado.' };
    }
    return { ok: true, data: sinPinAcceso(r.cliente) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo eliminar el socio.',
    };
  }
}

export async function obtenerClientePorUsuarioId(supabase, usuarioId) {
  const uid = String(usuarioId || '').trim();
  if (!uid) return { data: null };
  if (!supabase || uid.startsWith('local-') || uid.startsWith('socio-')) {
    const found = leerLocalClientes().find(
      (c) =>
        (String(c.usuario_id) === uid || String(c.id) === uid.replace(/^socio-/, '')) &&
        c.activo !== false,
    );
    return { data: found || null };
  }
  const { data, error } = await secureFrom('clientes_maquinas')
    .select('*')
    .eq('usuario_id', uid)
    .eq('activo', true)
    .limit(1)
    .maybeSingle();
  if (error) {
    if (faltaTabla(error)) {
      const found = leerLocalClientes().find((c) => String(c.usuario_id) === uid && c.activo !== false);
      return { data: found || null, aviso: AVISO_FALTA_CLIENTES_MAQUINAS };
    }
    // Columna usuario_id aún no existe
    if (String(error.message || '').toLowerCase().includes('usuario_id')) {
      return { data: null, aviso: 'Ejecuta supabase/fix_clientes_maquinas_usuario.sql en Supabase.' };
    }
    return { data: null, error: error.message };
  }
  return { data: data || null };
}

/** Resuelve el socio ligado a la sesión (por socio_3b_id o usuario_id). */
export async function obtenerClienteParaSesion(supabase, user) {
  const socioId = String(user?.socio_3b_id || '').trim();
  if (socioId) {
    const r = await obtenerClienteMaquinas(supabase, socioId);
    if (r.data) return r;
  }
  return obtenerClientePorUsuarioId(supabase, user?.id);
}

export function esUsuarioSocio3B(user) {
  if (!user) return false;
  if (user.socio_3b === true || user.excluir_nomina === true) return true;
  if (user.socio_3b_id) return true;
  return String(user?.rol || '').trim().toLowerCase() === 'cliente';
}

/** Usuario de sesión para login con PIN de Socio 3B (sin RH / sin nómina). */
export function usuarioSesionDesdeSocio3B(cliente) {
  if (!cliente?.id) return null;
  return {
    // Nunca usar usuario_id de la fila: la sesión socio no debe mapear a usuarios.
    id: `socio-${cliente.id}`,
    nombre: cliente.nombre || 'Socio 3B',
    rol: 'Cliente',
    sucursal_id: 'MAIN',
    activo: true,
    tipo_empleado: 'socio_3b',
    socio_3b: true,
    socio_3b_id: cliente.id,
    excluir_nomina: true,
  };
}

function normalizarPinAcceso(pin) {
  return String(pin || '').trim().replace(/\s+/g, '');
}

/**
 * Guarda PIN de acceso del socio (Configuración → PIN Socio 3B).
 * No crea usuario RH ni lo mete a nómina.
 */
export async function guardarPinAccesoSocio(supabase, clienteId, pinRaw) {
  if (!clienteId) return { ok: false, error: 'Socio inválido.' };
  const pin = normalizarPinAcceso(pinRaw);
  if (pin && pin.length < 4) return { ok: false, error: 'El PIN debe tener al menos 4 caracteres (o vacío para quitarlo).' };

  if (!supabase || String(clienteId).startsWith('local-')) {
    const patch = {
      pin_acceso: pin || null,
      tiene_pin_acceso: Boolean(pin),
      updated_at: new Date().toISOString(),
    };
    const lista = leerLocalClientes().map((c) =>
      String(c.id) === String(clienteId) ? { ...c, ...patch } : c,
    );
    guardarLocalClientes(lista);
    return {
      ok: true,
      data: sinPinAcceso(lista.find((c) => String(c.id) === String(clienteId))),
      aviso: !supabase ? AVISO_FALTA_CLIENTES_MAQUINAS : null,
    };
  }

  const { guardarPinAccesoSocioServidor } = await import('./serverAuth.js');
  const r = await guardarPinAccesoSocioServidor(clienteId, pin);
  if (!r.ok) return { ok: false, error: r.error };
  const refreshed = await obtenerClienteMaquinas(supabase, clienteId);
  return {
    ok: true,
    data: {
      ...(refreshed.data || { id: clienteId }),
      tiene_pin_acceso: Boolean(r.tiene_pin_acceso),
    },
  };
}

/** Busca socio activo por PIN de acceso (login vía servidor). */
export async function buscarSocioPorPinAcceso(supabase, pinRaw) {
  const pin = normalizarPinAcceso(pinRaw);
  if (!pin) return { data: null };

  if (!supabase) {
    const found = leerLocalClientes().find(
      (c) => c.activo !== false && normalizarPinAcceso(c.pin_acceso) === pin,
    );
    return { data: found ? sinPinAcceso(found) : null };
  }

  const { loginSocioPinServidor } = await import('./serverAuth.js');
  const r = await loginSocioPinServidor(pin);
  if (r.aviso && !r.match) return { data: null, aviso: r.aviso };
  if (r.error && !r.match) return { data: null, error: r.error };
  if (!r.match) return { data: null };
  return { data: r.cliente || null, user: r.user || null };
}

/**
 * Define PIN de acceso del socio (sin crear usuario de nómina/RH).
 * Sustituye el alta con rol Cliente en tabla usuarios.
 */
export async function darAltaUsuarioClienteMaquinas(supabase, cliente, { pin, nombre } = {}) {
  if (!cliente?.id) return { ok: false, error: 'Socio inválido.' };
  const pinStr = normalizarPinAcceso(pin);
  if (pinStr.length < 4) return { ok: false, error: 'El PIN debe tener al menos 4 caracteres.' };
  const nom = String(nombre || cliente.nombre || '').trim();
  if (nom && nom !== cliente.nombre) {
    await actualizarClienteMaquinas(supabase, cliente.id, { nombre: nom });
  }
  const r = await guardarPinAccesoSocio(supabase, cliente.id, pinStr);
  if (!r.ok) return r;
  return {
    ok: true,
    data: usuarioSesionDesdeSocio3B(r.data),
    cliente: r.data,
    aviso: r.aviso || null,
    sinNomina: true,
  };
}

/** Inyecta moneda virtual y registra split en IE VIRTUAL (categoría Clientes). */
export async function inyectarMonedaVirtualCliente(supabase, cliente, { montoBase, notas, user } = {}) {
  if (!cliente?.id) return { ok: false, error: 'Cliente inválido.' };
  const calc = calcularMonedaVirtualCliente({
    montoBase: montoBase ?? cliente.moneda_base ?? 10000,
    pctDescuento: cliente.pct_descuento ?? 0.15,
    pctEmpresa: cliente.pct_empresa ?? 0.6,
    pctCliente: cliente.pct_cliente ?? 0.4,
  });

  const fecha = hoyYmdNogales();
  const suc = codigoSucursalClienteMaquinas(cliente);
  const descBase = `Moneda virtual · ${cliente.nombre}`;

  // Empresa (60% del restante) → egreso/ingreso contable bajo Clientes
  const egresoEmp = await registrarEgresoContVirtual(supabase, {
    sucursal_id: suc,
    fecha,
    categoria_id: 'clientes-maquinas',
    categoria_nombre: 'Socio 3B',
    subcategoria_id: cliente.slug,
    subcategoria_nombre: cliente.nombre,
    monto: calc.monto_empresa,
    descripcion: `${descBase} · empresa ${Math.round((cliente.pct_empresa ?? 0.6) * 100)}%`,
    fuente: 'cliente_maquinas_moneda',
    ref_tabla: 'clientes_maquinas_moneda',
    ref_id: null,
    usuario_nombre: user?.nombre || null,
    cuenta: 'virtual',
  });

  const ingresoCli = await registrarIngresoContVirtual(supabase, {
    sucursal_id: suc,
    fecha,
    categoria_id: 'ing-clientes-maquinas',
    categoria_nombre: 'Socio 3B',
    subcategoria_id: cliente.slug,
    subcategoria_nombre: cliente.nombre,
    monto: calc.monto_cliente,
    descripcion: `${descBase} · cliente ${Math.round((cliente.pct_cliente ?? 0.4) * 100)}%`,
    fuente: 'cliente_maquinas_moneda',
    ref_tabla: 'clientes_maquinas_moneda',
    usuario_nombre: user?.nombre || null,
    cuenta: 'virtual',
  });

  const row = {
    cliente_id: cliente.id,
    fecha,
    monto_base: calc.monto_base,
    pct_descuento: calc.pct_descuento,
    tras_descuento: calc.tras_descuento,
    monto_empresa: calc.monto_empresa,
    monto_cliente: calc.monto_cliente,
    notas: String(notas || '').trim() || null,
    usuario_nombre: user?.nombre || null,
    ie_egreso_empresa_id: egresoEmp.id || null,
    ie_ingreso_cliente_id: ingresoCli.id || null,
  };

  if (!supabase || String(cliente.id).startsWith('local-')) {
    const id = `local-mon-${Date.now()}`;
    const lista = leerLocalMoneda();
    lista.unshift({ ...row, id, created_at: new Date().toISOString() });
    guardarLocalMoneda(lista);
    return { ok: true, data: { ...row, id }, calc, aviso: !supabase ? AVISO_FALTA_CLIENTES_MAQUINAS : null };
  }

  const { data, error } = await secureFrom('clientes_maquinas_moneda').insert([row]).select('*').single();
  if (error) {
    if (faltaTabla(error)) {
      const id = `local-mon-${Date.now()}`;
      const lista = leerLocalMoneda();
      lista.unshift({ ...row, id, created_at: new Date().toISOString() });
      guardarLocalMoneda(lista);
      return { ok: true, data: { ...row, id }, calc, aviso: AVISO_FALTA_CLIENTES_MAQUINAS };
    }
    return { ok: false, error: error.message, calc };
  }
  return { ok: true, data, calc };
}

export async function listarMonedaCliente(supabase, clienteId, { limite = 50 } = {}) {
  if (!clienteId) return { data: [] };
  if (!supabase || String(clienteId).startsWith('local-')) {
    return {
      data: leerLocalMoneda()
        .filter((m) => String(m.cliente_id) === String(clienteId))
        .slice(0, limite),
    };
  }
  const { data, error } = await secureFrom('clientes_maquinas_moneda')
    .select('*')
    .eq('cliente_id', clienteId)
    .order('created_at', { ascending: false })
    .limit(limite);
  if (error) {
    if (faltaTabla(error)) {
      return {
        data: leerLocalMoneda().filter((m) => String(m.cliente_id) === String(clienteId)).slice(0, limite),
        aviso: AVISO_FALTA_CLIENTES_MAQUINAS,
      };
    }
    return { data: [], error: error.message };
  }
  return { data: data || [] };
}

/** Etiqueta amigable para CE-* en pantallas IE / cortes. */
export function etiquetaSucursalClienteMaquinas(codigo, clientes = []) {
  const slug = slugDesdeSucursalCliente(codigo);
  if (!slug) return null;
  const found = (clientes || []).find((c) => String(c.slug).toLowerCase() === slug);
  return found ? `Socio 3B · ${found.nombre}` : `Socio 3B · ${slug}`;
}
