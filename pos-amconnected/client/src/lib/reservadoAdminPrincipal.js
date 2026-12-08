import { verificarAdminPrincipal } from './adminPrincipal.js';
import { tienePrivilegiosCompletos } from './roles.js';

/** Sin nombres personales reservados (privilegios solo por rol / es_admin_principal). */
export const RESERVADOS_ADMIN_PRINCIPAL = [];

export function esAdminPuedeUsarReservado(user) {
  return tienePrivilegiosCompletos(user);
}

export function textoContieneReservadoAdmin(_texto) {
  return false;
}

export function encontrarReservadoAdmin(_texto) {
  return null;
}

/**
 * Valida comentarios / categorías / motivos.
 * Ya no hay palabras reservadas por nombre personal.
 */
export function validarTextoSinReservadoAdmin(texto, user) {
  const hallado = encontrarReservadoAdmin(texto);
  if (!hallado) return { ok: true };
  if (esAdminPuedeUsarReservado(user)) return { ok: true };
  return {
    ok: false,
    requierePin: true,
    error:
      `No se puede usar «${hallado.toUpperCase()}» en comentarios ni categorías ` +
      `sin ser administrador o sin autorización (PUN del administrador principal).`,
  };
}

export async function asegurarTextoSinReservadoOPin(supabase, texto, { user, sucursal, promptFn = prompt } = {}) {
  const v = validarTextoSinReservadoAdmin(texto, user);
  if (v.ok) return { ok: true };
  if (!supabase) return { ok: false, error: v.error };

  const pin = promptFn(
    `${v.error}\n\nPUN del administrador principal para autorizar:`,
  );
  if (pin === null) return { ok: false, error: 'Autorización cancelada.', cancelado: true };
  const auth = await verificarAdminPrincipal(supabase, String(pin).trim(), sucursal);
  if (!auth.ok) return { ok: false, error: auth.error || 'PIN no autorizado.' };
  return { ok: true, autorizadoPor: auth.nombre };
}

/** Une varios campos de texto y valida el conjunto. */
export async function asegurarCamposSinReservadoOPin(supabase, campos, opts = {}) {
  const texto = (campos || []).filter(Boolean).join(' · ');
  return asegurarTextoSinReservadoOPin(supabase, texto, opts);
}
