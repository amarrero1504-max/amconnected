import { createClient } from '@supabase/supabase-js';
import { wrapSupabaseClient } from './secureTable.js';

function esPlaceholder(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s) return true;
  return s.includes('tu-proyecto') || s.includes('tu_anon') || s.includes('tu-clave') || s === 'tu_clave_anon';
}

function cleanKey(val) {
  return String(val || '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
}

let cachedPublicConfig = null;

async function cargarConfigPublica({ force = false } = {}) {
  if (cachedPublicConfig && !force) return cachedPublicConfig;
  try {
    const res = await fetch('/api/public-config', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      cachedPublicConfig = await res.json();
      return cachedPublicConfig;
    }
  } catch {
    /* ignore */
  }
  return cachedPublicConfig;
}

/**
 * Prioridad: secretos del host (/api/public-config) > pos3b-config.js > VITE_* del build.
 * Antes VITE_* ganaba y una key mala horneada en el build tapaba la config correcta del servidor.
 */
function leerCredencialesSupabase() {
  const runtime =
    typeof window !== 'undefined' && window.__POS3B_CONFIG__
      ? window.__POS3B_CONFIG__
      : null;
  const envUrl = import.meta.env.VITE_SUPABASE_URL;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const url = (
    (!esPlaceholder(cachedPublicConfig?.url) ? cachedPublicConfig.url : null) ||
    (!esPlaceholder(runtime?.url) ? runtime.url : null) ||
    (!esPlaceholder(envUrl) ? envUrl : null) ||
    ''
  ).replace(/\/+$/, '');
  const key = cleanKey(
    (!esPlaceholder(cachedPublicConfig?.anonKey) ? cachedPublicConfig.anonKey : null) ||
      (!esPlaceholder(runtime?.anonKey) ? runtime.anonKey : null) ||
      (!esPlaceholder(envKey) ? envKey : null) ||
      '',
  );
  return { url, key };
}

/** URL y anon key ya públicas en el cliente. El service worker las usa para renovar el push con la app cerrada. */
export function credencialesSupabasePublicas() {
  return leerCredencialesSupabase();
}

/** Cliente Supabase; se inicializa en main.jsx tras cargar pos3b-config.js */
export let supabase = null;
export let supabaseConfigured = false;

export function initSupabaseClient() {
  const { url, key } = leerCredencialesSupabase();
  supabaseConfigured = Boolean(url && key);
  // Tablas sensibles (usuarios, PINs, efectivo, socios…) van por /api/secure/table.
  supabase = supabaseConfigured
    ? wrapSupabaseClient(createClient(url, key))
    : null;
  return supabase;
}

/** Carga config pública del host y reinicia el cliente (siempre refresca en el primer ensure). */
export async function ensureSupabaseClient({ force = false } = {}) {
  await cargarConfigPublica({ force: force || !cachedPublicConfig });
  return initSupabaseClient();
}

/** Diagnóstico liviano: ¿la anon key del browser habla con el proyecto? */
export async function probarCredencialesSupabase() {
  const client = await ensureSupabaseClient({ force: true });
  if (!client) {
    return {
      ok: false,
      error:
        'Sin SUPABASE_URL / SUPABASE_ANON_KEY en el host. Revisa los secretos de la app.',
    };
  }
  try {
    const { error } = await client.from('usuarios').select('id').limit(1);
    if (!error) return { ok: true };
    const msg = String(error.message || '');
    if (/invalid api key|invalid jwt/i.test(msg)) {
      return {
        ok: false,
        error:
          'Invalid API key: la ANON key o la URL no son de este proyecto Supabase. Actualiza SUPABASE_URL y SUPABASE_ANON_KEY en secretos y recarga.',
      };
    }
    // Tabla/RLS: la key es válida aunque la query falle.
    return { ok: true, aviso: msg };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo probar Supabase.',
    };
  }
}
