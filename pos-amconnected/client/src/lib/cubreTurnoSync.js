import { marcarPinCubreTurnoActivo, purgarCacheLocalPinCubreTurno } from './cubreTurno.js';
import { normalizarCodigoTienda } from '../constants/sucursales.js';

export const AVISO_SIN_TABLA_PIN_CUBRE =
  'Falta la tabla en Supabase: ejecuta supabase/fix_pin_cubre_turno.sql (SQL Editor) para sincronizar el PIN de cubre turno entre todas las cajas.';

function faltaTabla(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('pos_pin_cubre_turno') ||
    (msg.includes('schema cache') && msg.includes('cubre'))
  );
}

function pinLimpio(v) {
  return String(v || '').trim();
}

/** @deprecated Mantener firma; ya no se usan filas con PIN en el cliente. */
export function elegirFilaPinCubreMasReciente() {
  return null;
}

/** @deprecated Los PINs ya no viajan al navegador. */
export function mapaPinsCubreDesdeFilas() {
  return {};
}

/**
 * Solo consulta si la tienda actual tiene PIN (nunca descarga el valor).
 */
export async function sincronizarPinsCubreTurnoDesdeNube(supabase, sucursal) {
  purgarCacheLocalPinCubreTurno();
  if (!supabase) return { ok: true, aviso: null, cambio: false };
  const suc = normalizarCodigoTienda(sucursal);
  if (!suc) return { ok: true, cambio: false };

  const r = await refrescarPinCubreTurnoSucursal(supabase, suc);
  if (!r.ok && r.sinTabla) {
    return { ok: false, aviso: r.aviso || AVISO_SIN_TABLA_PIN_CUBRE, cambio: false, sinTabla: true, error: r.error };
  }
  if (!r.ok) return { ok: false, error: r.error, cambio: false };
  return { ok: true, cambio: true, activo: Boolean(r.activo) };
}

/**
 * Lee si hay PIN configurado (booleano). Nunca expone el valor.
 */
export async function refrescarPinCubreTurnoSucursal(_supabase, sucursal) {
  purgarCacheLocalPinCubreTurno();
  const suc = normalizarCodigoTienda(sucursal);
  if (!suc) return { ok: false, error: 'Sucursal no válida.', activo: false, pin: '' };
  try {
    const { statusPinCubreTurnoServidor } = await import('./serverAuth.js');
    const r = await statusPinCubreTurnoServidor(suc);
    if (!r.ok) {
      if (faltaTabla(r.error)) {
        return {
          ok: false,
          sinTabla: true,
          aviso: AVISO_SIN_TABLA_PIN_CUBRE,
          error: r.error,
          activo: false,
          pin: '',
        };
      }
      return { ok: false, error: r.error, activo: false, pin: '' };
    }
    marcarPinCubreTurnoActivo(suc, Boolean(r.activo));
    // pin vacío a propósito: el cliente no debe comparar en claro.
    return {
      ok: true,
      activo: Boolean(r.activo),
      pin: '',
      desdeNube: true,
      sucursal_id: suc,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error',
      activo: false,
      pin: '',
    };
  }
}

/**
 * Mapa sucursal→activo (boolean). Nunca incluye el PIN.
 */
export async function cargarPinsCubreTurnoDesdeNube(_supabase) {
  purgarCacheLocalPinCubreTurno();
  try {
    const { statusAllPinsCubreTurnoServidor } = await import('./serverAuth.js');
    const r = await statusAllPinsCubreTurnoServidor();
    if (!r.ok) {
      if (faltaTabla(r.error)) {
        return { ok: false, aviso: AVISO_SIN_TABLA_PIN_CUBRE, sinTabla: true, error: r.error, pins: {}, activos: {} };
      }
      return { ok: false, error: r.error, pins: {}, activos: {} };
    }
    const activos = r.activos || {};
    for (const [suc, on] of Object.entries(activos)) {
      marcarPinCubreTurnoActivo(suc, Boolean(on));
    }
    // Compat: `pins` queda vacío; Configuración debe usar `activos`.
    return { ok: true, pins: {}, activos };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error',
      pins: {},
      activos: {},
    };
  }
}

/** Sube el PIN de una sucursal vía API (solo admin principal). */
export async function subirPinCubreTurnoANube(_supabase, sucursal, pin) {
  const suc = normalizarCodigoTienda(sucursal);
  if (!suc) return { ok: false, error: 'Sucursal no válida.' };
  const p = pinLimpio(pin);
  try {
    const { upsertPinCubreTurnoServidor } = await import('./serverAuth.js');
    const r = await upsertPinCubreTurnoServidor(suc, p);
    if (!r.ok) return { ok: false, error: r.error || 'No autorizado.' };
    marcarPinCubreTurnoActivo(suc, Boolean(p));
    return { ok: true, updated_at: new Date().toISOString(), activo: true, sucursal_id: suc };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo guardar el PIN.',
    };
  }
}

/** True si el PIN coincide con el de cubre turno de esa sucursal (comparación en servidor). */
export async function pinEsCubreTurnoDeSucursal(_supabase, pin, sucursal) {
  try {
    const { verifyPinCubreTurnoServidor } = await import('./serverAuth.js');
    const r = await verifyPinCubreTurnoServidor(pin, sucursal);
    return { coincide: Boolean(r.coincide), error: r.error || null };
  } catch (error) {
    return {
      coincide: false,
      error: error instanceof Error ? error.message : 'Error',
    };
  }
}

/**
 * Si el PIN no es de la tienda actual, indica en qué sucursal sí está (sin devolver el valor).
 */
export async function sucursalDePinCubreTurno(_supabase, pin) {
  const p = pinLimpio(pin);
  if (!p) return { ok: false, sucursal: null };
  try {
    const { verifyPinCubreTurnoServidor } = await import('./serverAuth.js');
    // verify con sucursal dummy: si no coincide, puede devolver otraSucursal.
    const r = await verifyPinCubreTurnoServidor(p, '__ANY__');
    if (r.coincide) return { ok: true, sucursal: null };
    if (r.otraSucursal) return { ok: true, sucursal: r.otraSucursal };
    return { ok: true, sucursal: null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error',
      sucursal: null,
    };
  }
}
