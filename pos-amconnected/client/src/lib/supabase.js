import { createClient } from '@supabase/supabase-js';
import { wrapSupabaseClient } from './secureTable.js';

function esPlaceholder(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s) return true;
  return s.includes('tu-proyecto') || s.includes('tu_anon') || s.includes('tu-clave') || s === 'tu_clave_anon';
}

let cachedPublicConfig = null;

async function cargarConfigPublica() {
  if (cachedPublicConfig) return cachedPublicConfig;
  try {
    const res = await fetch('/api/public-config', { credentials: 'include' });
    if (res.ok) {
      cachedPublicConfig = await res.json();
      return cachedPublicConfig;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function leerCredencialesSupabase() {
  const runtime =
    typeof window !== 'undefined' && window.__POS3B_CONFIG__
      ? window.__POS3B_CONFIG__
      : null;
  const envUrl = import.meta.env.VITE_SUPABASE_URL;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const url =
    (!esPlaceholder(envUrl) ? envUrl : null) ||
    (!esPlaceholder(runtime?.url) ? runtime.url : null) ||
    (!esPlaceholder(cachedPublicConfig?.url) ? cachedPublicConfig.url : null) ||
    '';
  const key =
    (!esPlaceholder(envKey) ? envKey : null) ||
    (!esPlaceholder(runtime?.anonKey) ? runtime.anonKey : null) ||
    (!esPlaceholder(cachedPublicConfig?.anonKey) ? cachedPublicConfig.anonKey : null) ||
    '';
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

/** Carga config pública del host y reinicia el cliente si hace falta. */
export async function ensureSupabaseClient() {
  if (supabaseConfigured && supabase) return supabase;
  await cargarConfigPublica();
  return initSupabaseClient();
}
