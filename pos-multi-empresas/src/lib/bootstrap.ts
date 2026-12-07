import "server-only";

import { ensureDemoSeed, ensureSchema, readDemoPins, sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import { setupAvailable } from "@/lib/setup-auth";

export type TiendaBootstrap = {
  id: string;
  codigo: string;
  nombre: string;
  empresaSlug: string;
  empresaNombre: string;
};

export type BootstrapPayload = {
  ok: boolean;
  signedIn: boolean;
  tiendas: TiendaBootstrap[];
  empresas: { slug: string; nombre: string }[];
  demoHints: { norte?: string; sur?: string } | null;
  setup: {
    needsSecret: boolean;
    available: boolean;
    reason?: string;
  };
  /** Si viene, el login está acotado a esa empresa (enlace /e/slug). */
  empresaSlug?: string | null;
  timedOut?: boolean;
};

const BOOT_MS = 3500;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function loadBootstrapInner(
  empresaSlug?: string | null,
): Promise<BootstrapPayload> {
  try {
    await ensureSchema();
  } catch {
    // listado tolera fallos de schema
  }

  let signedIn = false;
  try {
    signedIn = Boolean(await getSession());
  } catch {
    signedIn = false;
  }

  const slug = empresaSlug?.trim().toLowerCase() || null;

  let tiendas: TiendaBootstrap[] = [];
  try {
    await ensureDemoSeed();
    let rows: {
      id: string;
      codigo: string;
      nombre: string;
      empresa_slug: string;
      empresa_nombre: string;
    }[] = [];
    try {
      if (slug) {
        rows = await sql(
          `select s.id, s.codigo, s.nombre, e.slug as empresa_slug, e.nombre as empresa_nombre
           from sucursales s
           join empresas e on e.id = s.empresa_id
           join suscripciones sub on sub.empresa_id = e.id
           where s.activa = true
             and e.activa = true
             and e.slug = $1
             and sub.estado in ('trial', 'activa')
             and sub.vence_en > now()
           order by s.nombre`,
          [slug],
        );
      } else {
        rows = await sql(
          `select s.id, s.codigo, s.nombre, e.slug as empresa_slug, e.nombre as empresa_nombre
           from sucursales s
           join empresas e on e.id = s.empresa_id
           join suscripciones sub on sub.empresa_id = e.id
           where s.activa = true
             and e.activa = true
             and sub.estado in ('trial', 'activa')
             and sub.vence_en > now()
           order by e.nombre, s.nombre`,
        );
      }
    } catch {
      if (slug) {
        rows = await sql(
          `select s.id, s.codigo, s.nombre, e.slug as empresa_slug, e.nombre as empresa_nombre
           from sucursales s
           join empresas e on e.id = s.empresa_id
           where s.activa = true and e.activa = true and e.slug = $1
           order by s.nombre`,
          [slug],
        );
      } else {
        rows = await sql(
          `select s.id, s.codigo, s.nombre, e.slug as empresa_slug, e.nombre as empresa_nombre
           from sucursales s
           join empresas e on e.id = s.empresa_id
           where s.activa = true and e.activa = true
           order by e.nombre, s.nombre`,
        );
      }
    }
    tiendas = rows.map((r) => ({
      id: String(r.id),
      codigo: r.codigo,
      nombre: r.nombre,
      empresaSlug: r.empresa_slug,
      empresaNombre: r.empresa_nombre,
    }));
  } catch {
    tiendas = [];
  }

  let demoHints: { norte?: string; sur?: string } | null = null;
  try {
    await ensureDemoSeed();
    const pins = readDemoPins();
    if (!slug) {
      demoHints = pins;
    } else if (pins && (slug === "norte" || slug === "sur")) {
      demoHints = slug === "norte" ? { norte: pins.norte } : { sur: pins.sur };
    }
  } catch {
    demoHints = null;
  }

  const availability = setupAvailable();
  const insecure = process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() === "1";

  return {
    ok: true,
    signedIn,
    tiendas,
    empresas: tiendas.map((t) => ({
      slug: t.empresaSlug,
      nombre: t.empresaNombre,
    })),
    demoHints,
    empresaSlug: slug,
    setup: {
      needsSecret: !insecure,
      available: availability.ok,
      reason: availability.ok
        ? undefined
        : availability.reason,
    },
  };
}

export function emptyBootstrap(reason: string): BootstrapPayload {
  return {
    ok: false,
    signedIn: false,
    tiendas: [],
    empresas: [],
    demoHints: null,
    empresaSlug: null,
    setup: {
      needsSecret: true,
      available: false,
      reason,
    },
  };
}

/** Carga con tope de tiempo: la UI nunca debe esperar DB colgada. */
export async function loadBootstrap(
  empresaSlug?: string | null,
): Promise<BootstrapPayload> {
  try {
    return await withTimeout(loadBootstrapInner(empresaSlug), BOOT_MS);
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "No se pudo cargar el estado";
    const timedOut = msg.startsWith("timeout");
    return {
      ...emptyBootstrap(
        timedOut
          ? "La base de datos tardó demasiado. Recarga en unos segundos."
          : msg,
      ),
      empresaSlug: empresaSlug ?? null,
      timedOut,
    };
  }
}
