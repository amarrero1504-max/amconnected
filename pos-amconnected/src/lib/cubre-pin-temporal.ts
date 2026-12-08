import "server-only";

const GRACIA_MIN = 60;
const TZ = "-07:00";

export type SolicitudCtRow = {
  id?: string;
  estado?: string | null;
  pin_temporal?: string | null;
  sucursal_id?: string | null;
  fecha?: string | null;
  turno_id?: string | null;
  turno_etiqueta?: string | null;
  pin_valido_desde?: string | null;
  pin_valido_hasta?: string | null;
  ct_nombre?: string | null;
  ct_telefono?: string | null;
  ct_rh_id?: string | null;
  aceptada_at?: string | null;
};

export type ValidacionPinTemporal =
  | { ok: true; solicitud: SolicitudCtRow }
  | {
      ok: false;
      error?: string;
      razon?: string;
      faltaTabla?: boolean;
    };

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function normalizarCodigoTienda(codigo: unknown): string {
  return String(codigo || "")
    .trim()
    .toUpperCase();
}

export function etiquetaTiendaSimple(codigo: unknown): string {
  const s = normalizarCodigoTienda(codigo);
  if (!s) return "";
  if (s === "MAIN") return "Central de administración (MAIN)";
  if (s === "CEDIS") return "CEDIS · centro de distribución";
  if (s === "RUTA") return "Venta en ruta";
  if (s === "FUSION") return "Fusión";
  return s;
}

export function normalizarFechaYmd(fecha: unknown): string {
  if (!fecha) return "";
  if (typeof fecha === "string") {
    const m = fecha.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const t = fecha instanceof Date ? fecha : new Date(String(fecha));
  if (Number.isNaN(t.getTime())) return "";
  return ymdHermosillo(t);
}

export function ymdHermosillo(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Hermosillo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    const ms = date.getTime() - 7 * 60 * 60 * 1000;
    const u = new Date(ms);
    return `${u.getUTCFullYear()}-${pad2(u.getUTCMonth() + 1)}-${pad2(u.getUTCDate())}`;
  }
}

function sumarDiasYmd(ymd: string, dias: number): string {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** Ventana del PIN temporal: desde 00:00 del día → fin de turno + gracia (Sonora). */
export function ventanaPinParaFecha(
  fechaYmd: string,
  turnoId?: string | null,
  turnoEtiqueta?: string | null,
): {
  pin_valido_desde: string;
  pin_valido_hasta: string;
  turno_id: string | null;
} {
  const base = normalizarFechaYmd(fechaYmd);
  const desde = new Date(`${base}T00:00:00${TZ}`);
  const finTurno = estimarFinTurnoCt(base, turnoId, turnoEtiqueta);
  const hasta = new Date(finTurno.getTime() + GRACIA_MIN * 60 * 1000);
  return {
    pin_valido_desde: desde.toISOString(),
    pin_valido_hasta: hasta.toISOString(),
    turno_id: turnoId || null,
  };
}

export function estimarFinTurnoCt(
  fechaYmd: string,
  turnoId?: string | null,
  turnoEtiqueta?: string | null,
): Date {
  const base = normalizarFechaYmd(fechaYmd);
  const id = String(turnoId || "").toLowerCase();
  const et = String(turnoEtiqueta || "").toLowerCase();
  const rango = String(turnoEtiqueta || "").match(
    /(\d{1,2}):(\d{2})\s*[–\-aà]\s*(\d{1,2}):(\d{2})/i,
  );
  let hFin = 22;
  let mFin = 0;
  let nextDay = false;
  if (rango) {
    hFin = Number(rango[3]);
    mFin = Number(rango[4]);
    const ini = Number(rango[1]) * 60 + Number(rango[2]);
    const fin = hFin * 60 + mFin;
    nextDay = fin <= ini;
  } else if (
    id.includes("noche") ||
    id.includes("nocturn") ||
    et.includes("noche") ||
    et.includes("nocturn")
  ) {
    hFin = 6;
    mFin = 0;
    nextDay = true;
  } else if (
    id.includes("manana") ||
    id.includes("mañana") ||
    et.includes("mañana") ||
    et.includes("manana")
  ) {
    hFin = 14;
    mFin = 0;
  } else if (id.includes("tarde") || et.includes("tarde")) {
    hFin = 22;
    mFin = 0;
  } else if (id.includes("diurn") || et.includes("diurn")) {
    hFin = 22;
    mFin = 0;
  }
  const ymdFin = nextDay ? sumarDiasYmd(base, 1) : base;
  return new Date(`${ymdFin}T${pad2(hFin)}:${pad2(mFin)}:00${TZ}`);
}

export function pinTemporalCtVisible(
  solicitud: SolicitudCtRow | null | undefined,
  ahora: Date = new Date(),
): boolean {
  if (!solicitud) return false;
  const est = String(solicitud.estado || "");
  if (est !== "aceptada" && est !== "cumplida") return false;
  const pin = String(solicitud.pin_temporal || "").trim();
  if (!pin) return false;
  const t = ahora instanceof Date ? ahora : new Date(ahora);
  if (solicitud.pin_valido_hasta && new Date(solicitud.pin_valido_hasta) < t) {
    return false;
  }
  if (!solicitud.pin_valido_hasta && solicitud.fecha) {
    const fin = estimarFinTurnoCt(
      solicitud.fecha,
      solicitud.turno_id,
      solicitud.turno_etiqueta,
    );
    if (t.getTime() > fin.getTime() + GRACIA_MIN * 60 * 1000) return false;
  }
  return true;
}

export function pinTemporalCtActivo(
  solicitud: SolicitudCtRow | null | undefined,
  ahora: Date = new Date(),
): boolean {
  if (!pinTemporalCtVisible(solicitud, ahora)) return false;
  const t = ahora instanceof Date ? ahora : new Date(ahora);
  if (solicitud?.pin_valido_desde) {
    if (new Date(solicitud.pin_valido_desde) > t) return false;
    return true;
  }
  const dia = normalizarFechaYmd(solicitud?.fecha);
  if (dia && dia > ymdHermosillo(t)) return false;
  return true;
}

export function resolverPinTemporalEncontrado(
  rows: SolicitudCtRow[],
  sucursalLogin: string,
  ahora: Date = new Date(),
): ValidacionPinTemporal {
  const mismaTienda = (rows || []).filter(
    (s) => normalizarCodigoTienda(s.sucursal_id) === sucursalLogin,
  );
  const candidatas = mismaTienda.length ? mismaTienda : rows || [];

  const activa = mismaTienda.find((s) => pinTemporalCtActivo(s, ahora));
  if (activa) return { ok: true, solicitud: activa };

  if (mismaTienda.length) {
    const s = mismaTienda[0];
    const dia = normalizarFechaYmd(s.fecha);
    const hoy = ymdHermosillo(ahora);
    if (dia && dia > hoy) {
      return {
        ok: false,
        razon: "fecha_futura",
        error:
          `Ese PIN temporal es para el ${dia} en ${etiquetaTiendaSimple(sucursalLogin)}. ` +
          "Hoy aún no se puede usar en caja (sí puedes verlo en tu celular).",
      };
    }
    if (s.pin_valido_hasta && new Date(s.pin_valido_hasta) < ahora) {
      return {
        ok: false,
        razon: "vencido",
        error:
          `Ese PIN temporal ya venció (válido hasta el cierre del turno + ${GRACIA_MIN} min). ` +
          "Pide una nueva cobertura o usa el PIN de tienda.",
      };
    }
    if (!pinTemporalCtVisible(s, ahora)) {
      return {
        ok: false,
        razon: "inactivo",
        error: "Ese PIN temporal ya no está activo para esta cobertura.",
      };
    }
  }

  const otra = candidatas[0];
  if (otra && normalizarCodigoTienda(otra.sucursal_id) !== sucursalLogin) {
    return {
      ok: false,
      razon: "otra_tienda",
      error:
        `Ese PIN temporal es para ${etiquetaTiendaSimple(otra.sucursal_id)}` +
        (otra.fecha ? ` · ${normalizarFechaYmd(otra.fecha)}` : "") +
        `. En esta caja (${etiquetaTiendaSimple(sucursalLogin)}) no aplica.`,
    };
  }

  return { ok: false };
}

export function construirUsuarioDesdeSolicitudCt(solicitud: SolicitudCtRow) {
  const suc = normalizarCodigoTienda(solicitud?.sucursal_id) || "MAIN";
  return {
    id: null as string | null,
    nombre: String(solicitud?.ct_nombre || "Cubre turno").trim(),
    telefono: String(solicitud?.ct_telefono || "").replace(/\D/g, ""),
    rol: "Cajero",
    sucursal_id: suc,
    esCubreTurno: true,
    cubreSolicitudId: solicitud?.id || null,
    cubreFecha: solicitud?.fecha || null,
    turno_id: solicitud?.turno_id || null,
    turno_horario: null as string | null,
    dispositivo_id: null as string | null,
    ct_rh_id: solicitud?.ct_rh_id || null,
  };
}

/** Respuesta al cliente: sin pin_temporal. */
export function solicitudPublica(solicitud: SolicitudCtRow) {
  const { pin_temporal: _p, ...rest } = solicitud;
  return {
    ...rest,
    tiene_pin_temporal: Boolean(_p),
  };
}
