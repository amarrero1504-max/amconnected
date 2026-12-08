/**
 * PIN personal del CT para su celular (app / PWA).
 * Validación y generación ocurren en el servidor — el browser no lista PINs.
 */
import { detectarMobile } from './notificacionesDispositivo.js';
import { obtenerIdDispositivoLocal } from './dispositivoUsuario.js';
import { generarPinCubreTurnoAleatorio } from './cubreTurno.js';

export function esDispositivoMovilCt() {
  return detectarMobile();
}

export function generarPinMovilCt() {
  return generarPinCubreTurnoAleatorio();
}

/**
 * Asegura PIN móvil vía API (admin principal).
 * Solo devuelve el PIN en claro al generar/regenerar.
 */
export async function asegurarPinMovilCt(_supabase, empleado, { forzar = false } = {}) {
  if (!empleado?.id) return { ok: false, error: 'CT inválido.' };
  try {
    const { asegurarPinMovilCtServidor } = await import('./serverAuth.js');
    return await asegurarPinMovilCtServidor(empleado.id, { forzar });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo generar el PIN.',
    };
  }
}

/**
 * Valida PIN personal CT en el servidor (no descarga extras/PINs).
 */
export async function validarPinMovilCt(_supabase, pin) {
  const p = String(pin || '').trim();
  if (!p) return { ok: false };

  try {
    const { verifyPinMovilCtServidor } = await import('./serverAuth.js');
    const r = await verifyPinMovilCtServidor(p, {
      deviceId: obtenerIdDispositivoLocal(),
      isMobile: esDispositivoMovilCt(),
    });

    if (!r.match && !r.pinCt) return { ok: false };
    if (!r.ok) {
      return {
        ok: false,
        error: r.error,
        soloMovil: r.soloMovil,
        dispositivoAjeno: r.dispositivoAjeno,
        pinCt: r.pinCt || r.match,
      };
    }

    return {
      ok: true,
      empleado: r.empleado,
      usuario: r.usuario || construirUsuarioCtMovil(r.empleado),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo validar el PIN.',
    };
  }
}

export function construirUsuarioCtMovil(empleado) {
  return {
    id: null,
    rh_id: empleado?.id,
    nombre: empleado?.nombre || empleado?.nombre_completo || 'Cubre turno',
    telefono: String(empleado?.telefono || '').replace(/\D/g, ''),
    rol: 'Cajero',
    sucursal_id: empleado?.sucursal_id || 'MAIN',
    esCubreTurno: true,
    esCtMovil: true,
    ctRhId: empleado?.id,
    ctPinMovil: true,
    dispositivo_id: obtenerIdDispositivoLocal(),
  };
}

/** Libera anclaje de dispositivo (RH / admin) vía servidor. */
export async function liberarDispositivoPinMovilCt(_supabase, rhId) {
  if (!rhId) return { ok: false, error: 'CT inválido.' };
  try {
    const { liberarPinMovilCtServidor } = await import('./serverAuth.js');
    return await liberarPinMovilCtServidor(rhId);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo liberar.',
    };
  }
}

/** Estado sin revelar el PIN. */
export async function statusPinMovilCt(rhId) {
  try {
    const { statusPinMovilCtServidor } = await import('./serverAuth.js');
    return await statusPinMovilCtServidor(rhId);
  } catch (error) {
    return {
      ok: false,
      configurado: false,
      error: error instanceof Error ? error.message : 'Error',
    };
  }
}
