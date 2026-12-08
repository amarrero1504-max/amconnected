/**
 * Auth/ops privilegiadas vía API del host Next (pos-amconnected).
 * Solo el administrador principal puede mutar usuarios / PINs / cubre-turno.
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

/** Login Socio 3B por PIN (servidor; rate-limit; no descarga PINs). */
export async function loginSocioPinServidor(pin) {
  const { res, data } = await postJson('/api/auth/socio-pin', {
    pin: String(pin || '').replace(/\D/g, ''),
  });
  if (res.status === 429) {
    return { ok: false, match: false, error: data?.error || 'Demasiados intentos.', user: null, cliente: null };
  }
  // Tabla socios faltante / sin match: no bloquear login de empleados.
  if (data?.aviso && !data?.match) {
    return {
      ok: true,
      match: false,
      aviso: data.aviso,
      error: null,
      user: null,
      cliente: null,
    };
  }
  if (!res.ok || !data?.ok) {
    // Sonda de socio: nunca bloquear el login de empleados por errores de servidor/tabla.
    const err = String(data?.error || 'Error de servidor.');
    return {
      ok: true,
      match: false,
      aviso: err,
      error: null,
      user: null,
      cliente: null,
    };
  }
  return {
    ok: true,
    match: Boolean(data.match && data.user),
    aviso: data.aviso || null,
    error: null,
    user: data.user || null,
    cliente: data.cliente || null,
  };
}

/** Mutaciones coberturas CT (solicitar / aceptar / rechazar) en servidor. */
export async function cubreSolicitudesActionServidor(action, body = {}) {
  const { res, data } = await postJson('/api/secure/cubre-solicitudes', {
    action,
    ...body,
  });
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      error: data?.error || 'No autorizado.',
      solicitud: null,
      pin: null,
      mensaje: null,
    };
  }
  return {
    ok: true,
    solicitud: data.solicitud || null,
    pin: data.pin || null,
    mensaje: data.mensaje || null,
  };
}

/** CRUD socios (clientes_maquinas) vía servidor — admin principal. */
export async function clientesMaquinasActionServidor(action, body = {}) {
  const { res, data } = await postJson('/api/secure/clientes-maquinas', {
    action,
    ...body,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.', cliente: null };
  }
  return { ok: true, cliente: data.cliente || null };
}

/** Autorización turno fuera de horario (grant/sync/revoke/list) en servidor. */
export async function autorizacionTurnoFhActionServidor(action, body = {}) {
  const { res, data } = await postJson('/api/secure/autorizacion-turno-fh', {
    action,
    ...body,
  });
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      status: res.status,
      error: data?.error || 'No autorizado.',
      vigente: false,
      entry: null,
      data: [],
      aviso: data?.aviso || null,
    };
  }
  return {
    ok: true,
    status: res.status,
    vigente: Boolean(data.vigente),
    entry: data.entry || null,
    data: data.data || [],
    aviso: data.aviso || null,
    soloLocal: Boolean(data.soloLocal),
    admin: data.admin || null,
    error: null,
  };
}

/** Guardar/quitar PIN Socio 3B (admin principal). */
export async function guardarPinAccesoSocioServidor(clienteId, pin) {
  const { res, data } = await postJson('/api/secure/socio-pin', {
    clienteId,
    pin: pin == null ? '' : String(pin),
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.' };
  }
  return { ok: true, tiene_pin_acceso: Boolean(data.tiene_pin_acceso) };
}

/** Login: valida PIN en servidor y crea cookie httpOnly. */
export async function loginConPinServidor(pin, sucursalId) {
  const { res, data } = await postJson('/api/auth/login', {
    pin: String(pin || '').replace(/\D/g, ''),
    sucursalId: String(sucursalId || 'MAIN'),
  });
  if (!res.ok || !data?.ok || !data.user) {
    const err = String(data?.error || '');
    if (/invalid api key|invalid jwt|service_role|supabase/i.test(err)) {
      return {
        user: null,
        error:
          err ||
          'La clave de Supabase del servidor no es válida. Revisa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en los secretos de la app.',
      };
    }
    return { user: null, error: err || 'PIN incorrecto.' };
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
  return { ok: true, activo: true };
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

/** Estado de PIN cubre (solo booleano; nunca el valor). */
export async function statusPinCubreTurnoServidor(sucursalId) {
  const { res, data } = await postJson('/api/secure/cubre-turno', {
    action: 'status',
    sucursalId,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, activo: false, error: data?.error || 'Error' };
  }
  return { ok: true, activo: Boolean(data.activo), sucursal_id: data.sucursal_id };
}

export async function statusAllPinsCubreTurnoServidor() {
  const { res, data } = await postJson('/api/secure/cubre-turno', {
    action: 'status-all',
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, activos: {}, error: data?.error || 'No autorizado.' };
  }
  return { ok: true, activos: data.activos || {} };
}

/** Verifica PIN cubre en servidor (no descarga el PIN). */
export async function verifyPinCubreTurnoServidor(pin, sucursalId) {
  const { res, data } = await postJson('/api/secure/cubre-turno', {
    action: 'verify',
    pin: String(pin || '').trim(),
    sucursalId,
  });
  if (!res.ok && res.status !== 200) {
    return {
      ok: false,
      coincide: false,
      error: data?.error || 'Error al verificar.',
      otraSucursal: data?.otraSucursal || null,
    };
  }
  return {
    ok: true,
    coincide: Boolean(data?.coincide),
    otraSucursal: data?.otraSucursal || null,
    error: data?.error || null,
  };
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

async function usuariosAction(action, body = {}) {
  const { res, data } = await postJson('/api/secure/usuarios', { action, ...body });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.', data };
  }
  return { ok: true, ...data };
}

export async function listarUsuariosMatchServidor() {
  const r = await usuariosAction('list-match');
  if (!r.ok) return { ok: false, error: r.error, usuarios: [] };
  return { ok: true, usuarios: r.usuarios || [] };
}

export async function findUsuarioPorPinServidor(pin) {
  const r = await usuariosAction('find-by-pin', { pin });
  if (!r.ok) return { ok: false, error: r.error, user: null };
  return { ok: true, user: r.user || null };
}

export async function pinOcupadoServidor(pin, sucursalId, excluirUsuarioId) {
  const r = await usuariosAction('pin-ocupado', {
    pin,
    sucursalId,
    excluirUsuarioId,
  });
  if (!r.ok) return { ocupado: false, error: r.error };
  return {
    ocupado: Boolean(r.ocupado),
    usuario: r.usuario || null,
  };
}

export async function insertUsuarioServidor(payload) {
  const r = await usuariosAction('insert', { payload });
  if (!r.ok) return { ok: false, error: r.error, user: null };
  return { ok: true, user: r.user };
}

export async function updateUsuarioServidor(id, patch) {
  const r = await usuariosAction('update', { id, patch });
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true };
}

export async function updateUsuariosManyServidor(ids, patch) {
  const r = await usuariosAction('update-many', { ids, patch });
  if (!r.ok) return { ok: false, error: r.error, ids: [] };
  return { ok: true, ids: r.ids || ids };
}

export async function getUsuarioServidor(id) {
  const r = await usuariosAction('get', { id });
  if (!r.ok) return { ok: false, error: r.error, user: null };
  return { ok: true, user: r.user };
}

export async function deleteUsuarioServidor(id) {
  const r = await usuariosAction('delete', { id });
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true };
}

/** CRUD recolectores vía servidor (admin principal). */
export async function repartidoresActionServidor(action, body = {}) {
  const { res, data } = await postJson('/api/secure/repartidores', { action, ...body });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.', id: null };
  }
  return { ok: true, id: data.id || null };
}

/** Inserta expediente RH vía servidor (admin principal). */
export async function insertRhEmpleadoServidor(payload) {
  const { res, data } = await postJson('/api/secure/rh-empleados', {
    action: 'insert',
    payload,
  });
  if (!res.ok || !data?.ok) {
    return {
      data: null,
      error: { message: data?.error || 'No autorizado.', code: data?.code },
    };
  }
  return { data: data.empleado || null, error: null };
}

/** Actualiza expediente RH vía servidor (admin principal). */
export async function updateRhEmpleadoServidor(id, patch) {
  const { res, data } = await postJson('/api/secure/rh-empleados', {
    action: 'update',
    id,
    patch,
  });
  if (!res.ok || !data?.ok) {
    return {
      data: null,
      error: { message: data?.error || 'No autorizado.', code: data?.code },
    };
  }
  return { data: data.empleado || null, error: null };
}

export async function loginRepartidorPinServidor(pin) {
  const { res, data } = await postJson('/api/auth/repartidor-pin', {
    pin: String(pin || '').trim(),
  });
  if (!res.ok || !data?.ok) {
    return { user: null, error: data?.error || 'PIN incorrecto.' };
  }
  return {
    user: data.user || null,
    error: null,
    recolectorId: data.recolectorId,
  };
}

/**
 * Valida PIN temporal de cobertura CT en el servidor (rate-limit; sin query anon).
 * @param {string} pin
 * @param {string} sucursalId
 * @param {{ login?: boolean }} [opts] login=false omite cookie de sesión (firma/checador).
 */
export async function verifyPinTemporalCtServidor(pin, sucursalId, opts = {}) {
  const { res, data } = await postJson('/api/auth/cubre-pin-temporal', {
    pin: String(pin || '').trim(),
    sucursalId: String(sucursalId || '').trim(),
    login: opts.login !== false,
  });
  if (res.status === 429) {
    return {
      ok: false,
      match: false,
      error: data?.error || 'Demasiados intentos.',
      razon: 'rate_limit',
    };
  }
  if (res.status >= 500 || (data && data.ok === false && !data.match)) {
    return {
      ok: false,
      match: false,
      error: data?.error || 'Error de servidor.',
    };
  }
  return {
    ok: Boolean(data?.ok),
    match: Boolean(data?.match && (data?.usuario || data?.solicitud)),
    faltaTabla: Boolean(data?.faltaTabla),
    razon: data?.razon || null,
    error: data?.error || null,
    usuario: data?.usuario || null,
    solicitud: data?.solicitud || null,
  };
}

/** Login PIN móvil CT (servidor; no descarga PINs). */
export async function verifyPinMovilCtServidor(pin, { deviceId, isMobile } = {}) {
  const { res, data } = await postJson('/api/auth/cubre-pin-movil', {
    pin: String(pin || '').trim(),
    deviceId: deviceId || '',
    isMobile: Boolean(isMobile),
  });
  if (res.status >= 500) {
    return { ok: false, match: false, error: data?.error || 'Error de servidor.' };
  }
  return {
    ok: Boolean(data?.ok && data?.match && data?.usuario),
    match: Boolean(data?.match),
    pinCt: Boolean(data?.pinCt || data?.match),
    soloMovil: Boolean(data?.soloMovil),
    dispositivoAjeno: Boolean(data?.dispositivoAjeno),
    error: data?.error || null,
    usuario: data?.usuario || null,
    empleado: data?.empleado || null,
  };
}

export async function asegurarPinMovilCtServidor(rhId, { forzar = false } = {}) {
  const { res, data } = await postJson('/api/secure/cubre-pin-movil', {
    action: forzar ? 'regenerar' : 'ensure',
    rhId,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.' };
  }
  return {
    ok: true,
    pin: data.pin || null,
    yaExiste: Boolean(data.yaExiste),
    regenerado: Boolean(data.regenerado),
    dispositivoAnclado: Boolean(data.dispositivoAnclado),
  };
}

export async function liberarPinMovilCtServidor(rhId) {
  const { res, data } = await postJson('/api/secure/cubre-pin-movil', {
    action: 'liberar',
    rhId,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'No autorizado.' };
  }
  return { ok: true };
}

export async function statusPinMovilCtServidor(rhId) {
  const { res, data } = await postJson('/api/secure/cubre-pin-movil', {
    action: 'status',
    rhId,
  });
  if (!res.ok || !data?.ok) {
    return { ok: false, configurado: false, error: data?.error || 'No autorizado.' };
  }
  return {
    ok: true,
    configurado: Boolean(data.configurado),
    dispositivoAnclado: Boolean(data.dispositivoAnclado),
  };
}
