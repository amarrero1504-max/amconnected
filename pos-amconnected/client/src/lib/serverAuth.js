/**
 * Auth/ops privilegiadas vía API del host Next (pos-amconnected).
 * Evita consultar PIN o escribir tablas admin con la anon key desde el browser.
 */

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

/** Login: valida PIN en servidor y crea cookie httpOnly. */
export async function loginConPinServidor(pin, sucursalId) {
  const { res, data } = await postJson('/api/auth/login', {
    pin: String(pin || '').trim(),
    sucursalId: String(sucursalId || 'MAIN'),
  });
  if (!res.ok || !data?.ok || !data.user) {
    return { user: null, error: data?.error || 'PIN incorrecto.' };
  }
  return { user: data.user, error: null };
}

/** Resuelve un PIN en servidor (sesión obligatoria; expectedUserId limita a esa persona). */
export async function resolverPinServidor(pin, sucursalId, opts = {}) {
  const body = {
    pin: String(pin || '').trim(),
    sucursalId: String(sucursalId || 'MAIN'),
  };
  if (opts.expectedUserId) body.expectedUserId = String(opts.expectedUserId);
  const { res, data } = await postJson('/api/auth/resolve-pin', body);
  if (!res.ok || !data?.ok || !data.user) {
    return { user: null, error: data?.error || 'PIN incorrecto.' };
  }
  return { user: data.user, error: null };
}

export async function logoutServidor() {
  try {
    await postJson('/api/auth/logout', {});
  } catch {
    /* ignore */
  }
}

export async function upsertPinCubreTurnoServidor(sucursalId, pin) {
  const { res, data } = await postJson('/api/secure/cubre-turno', {
    action: 'upsert',
    sucursalId,
    pin,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.' };
  }
  return { ok: true };
}

export async function deletePinCubreTurnoServidor(sucursalId) {
  const { res, data } = await postJson('/api/secure/cubre-turno', {
    action: 'delete',
    sucursalId,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.' };
  }
  return { ok: true };
}

export async function updateUsuarioDispositivoServidor(userId, patch) {
  const { res, data } = await postJson('/api/secure/usuario-dispositivo', {
    userId,
    patch,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.' };
  }
  return { ok: true };
}
