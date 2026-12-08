import { normalizarRol } from './roles.js';
import { verificarPinAdministradorGlobal } from './autorizacionTurnoFueraHorario.js';

export function normalizarNombrePersona(nombre) {
  return String(nombre || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** @deprecated Sin privilegios por nombre. Conservado vacío por compatibilidad. */
export const PATRONES_ADMIN_PRINCIPAL = [];

/** Ya no hay admin principal por coincidencia de nombre. */
export function nombreEsAdminPrincipal(_nombre) {
  return false;
}

/**
 * Cuenta marcada como administrador principal (`es_admin_principal`).
 * Puede ocultarse de listados de Usuarios/RH según la UI.
 */
export function esCuentaAdminPrincipalOculta(user) {
  return user?.es_admin_principal === true;
}

/**
 * Administrador principal: solo la marca `es_admin_principal` + rol Administrador.
 */
export function esAdministradorPrincipal(user) {
  if (!user) return false;
  if (normalizarRol(user.rol) !== 'Administrador') return false;
  return user.es_admin_principal === true;
}

/** Quita la cuenta del administrador principal de listas visibles. */
export function omitirAdminPrincipalOculto(lista) {
  return (lista || []).filter((u) => !esCuentaAdminPrincipalOculta(u));
}

/**
 * Valida el PUN o PIN del administrador principal (cuenta con `es_admin_principal`).
 */
export async function verificarAdminPrincipal(supabase, pin, _sucursal) {
  const credencial = String(pin || '').trim();
  const auth = await verificarPinAdministradorGlobal(supabase, credencial);
  if (auth.ok && esAdministradorPrincipal(auth.user) && !esCuentaAdminPrincipalOculta(auth.user)) {
    return auth;
  }
  const { entrarConPun } = await import('./punAdminPrincipal.js');
  const porPun = await entrarConPun(supabase, credencial);
  if (porPun.ok && esAdministradorPrincipal(porPun.user)) {
    return { ok: true, user: porPun.user, nombre: porPun.user.nombre || 'Administrador principal' };
  }
  return {
    ok: false,
    error: 'Solo el administrador principal puede realizar esta acción. Usa su PUN.',
  };
}
