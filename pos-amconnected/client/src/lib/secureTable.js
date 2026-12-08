/**
 * Query builder compatible con el subset de supabase-js usado en el SPA,
 * pero ejecutado en el host (/api/secure/table) con cookie de sesión.
 * Así las tablas sensibles no se tocan con la anon key del browser.
 */

const SECURE_TABLES = new Set([
  'usuarios',
  'clientes_maquinas',
  'clientes_maquinas_moneda',
  'repartidores',
  'transito_efectivo',
  'contabilidad_notificaciones',
  'pos_autorizacion_turno_fh',
  // Coberturas CT (PIN temporal) + RH + dinero / vales / préstamos
  'pos_cubre_solicitudes',
  'rh_recontratacion_pins',
  'rh_empleados',
  'prestamos',
  'prestamos_interarea',
  'vales',
  'pagares',
  'fondo_prestamos_mov',
  // Cortes / gastos / nómina
  'cortes_caja',
  'cortes_contabilidad_cierres',
  'cortes_contabilidad_gastos',
  'cortes_contabilidad_estado',
  'cortes_contabilidad_folios',
  'gastos_evidencia',
  'gastos_evidencia_archivos',
  'nomina_periodos',
  'nomina_lineas',
  'asistencias',
]);

export function esTablaSegura(nombre) {
  return SECURE_TABLES.has(String(nombre || '').trim());
}

async function postTable(body) {
  const res = await fetch('/api/secure/table', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    return {
      data: null,
      error: {
        message: json?.error || `Error ${res.status}`,
        code: json?.code || String(res.status),
        details: json?.details || null,
        hint: json?.hint || null,
      },
      count: json?.count ?? null,
      status: res.status,
      statusText: res.statusText,
    };
  }
  return {
    data: json.data ?? null,
    error: null,
    count: json.count ?? null,
    status: json.status ?? 200,
    statusText: json.statusText || 'OK',
  };
}

function createBuilder(table) {
  const state = {
    table,
    method: 'select',
    columns: '*',
    values: undefined,
    filters: [],
    order: [],
    limit: undefined,
    range: undefined,
    single: false,
    maybeSingle: false,
    head: false,
    count: null,
    onConflict: undefined,
  };

  const builder = {
    select(columns = '*', opts = {}) {
      state.method = state.method === 'insert' || state.method === 'update' || state.method === 'delete' || state.method === 'upsert'
        ? state.method
        : 'select';
      if (state.method === 'select') {
        state.columns = columns;
      } else {
        // .insert().select() / .update().select()
        state.columns = columns;
      }
      if (opts?.count) state.count = opts.count;
      if (opts?.head) state.head = true;
      return builder;
    },
    insert(values) {
      state.method = 'insert';
      state.values = values;
      return builder;
    },
    update(values) {
      state.method = 'update';
      state.values = values;
      return builder;
    },
    delete() {
      state.method = 'delete';
      return builder;
    },
    upsert(values, opts = {}) {
      state.method = 'upsert';
      state.values = values;
      if (opts?.onConflict) state.onConflict = opts.onConflict;
      return builder;
    },
    eq(column, value) {
      state.filters.push({ op: 'eq', column, value });
      return builder;
    },
    neq(column, value) {
      state.filters.push({ op: 'neq', column, value });
      return builder;
    },
    gt(column, value) {
      state.filters.push({ op: 'gt', column, value });
      return builder;
    },
    gte(column, value) {
      state.filters.push({ op: 'gte', column, value });
      return builder;
    },
    lt(column, value) {
      state.filters.push({ op: 'lt', column, value });
      return builder;
    },
    lte(column, value) {
      state.filters.push({ op: 'lte', column, value });
      return builder;
    },
    like(column, value) {
      state.filters.push({ op: 'like', column, value });
      return builder;
    },
    ilike(column, value) {
      state.filters.push({ op: 'ilike', column, value });
      return builder;
    },
    in(column, value) {
      state.filters.push({ op: 'in', column, value: Array.isArray(value) ? value : [] });
      return builder;
    },
    is(column, value) {
      state.filters.push({ op: 'is', column, value });
      return builder;
    },
    not(column, op, value) {
      state.filters.push({ op: 'not', column, value: { op, value } });
      return builder;
    },
    order(column, opts = {}) {
      state.order.push({ column, ascending: opts.ascending !== false });
      return builder;
    },
    limit(n) {
      state.limit = n;
      return builder;
    },
    range(from, to) {
      state.range = { from, to };
      return builder;
    },
    single() {
      state.single = true;
      return builder;
    },
    maybeSingle() {
      state.maybeSingle = true;
      return builder;
    },
    then(onFulfilled, onRejected) {
      return postTable({
        table: state.table,
        method: state.method,
        columns: state.columns,
        values: state.values,
        filters: state.filters,
        order: state.order,
        limit: state.limit,
        range: state.range,
        single: state.single,
        maybeSingle: state.maybeSingle,
        head: state.head,
        count: state.count,
        onConflict: state.onConflict,
      }).then(onFulfilled, onRejected);
    },
  };

  return builder;
}

/** Acceso autenticado a tablas sensibles (nunca con la anon key). */
export function secureFrom(table) {
  const name = String(table || '').trim();
  if (!esTablaSegura(name)) {
    throw new Error(`secureFrom: tabla no sensible "${name}". Usa supabase.from.`);
  }
  return createBuilder(name);
}

/** Envuelve createClient(...): .from(tablaSensibles) → proxy con sesión. */
export function wrapSupabaseClient(client) {
  if (!client || typeof client.from !== 'function') return client;
  const rawFrom = client.from.bind(client);
  client.from = (table) => {
    const name = String(table || '').trim();
    if (esTablaSegura(name)) return createBuilder(name);
    return rawFrom(table);
  };
  return client;
}
