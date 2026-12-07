import { redirect } from "next/navigation";
import {
  getLocalDemoHints,
  getSetupStatus,
  listEmpresasDemo,
} from "@/app/actions/auth";
import { HomeClient } from "@/components/home-client";
import { ensureSchema } from "@/lib/db";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  try {
    await ensureSchema();
  } catch {
    // La UI de setup/login puede seguir; ensureSchema se reintenta en acciones.
  }

  let session = null;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  if (session) redirect("/caja");

  let empresas: { slug: string; nombre: string }[] = [];
  let demoHints: { norte?: string; sur?: string } | null = null;
  let setup: {
    needsSecret: boolean;
    available: boolean;
    reason?: string;
  } = {
    needsSecret: true,
    available: false,
    reason: "No se pudo comprobar el estado de setup. Recarga en unos segundos.",
  };

  try {
    const result = await Promise.all([
      listEmpresasDemo(),
      getLocalDemoHints(),
      getSetupStatus(),
    ]);
    empresas = result[0];
    demoHints = result[1];
    setup = result[2];
  } catch {
    // Mantener fallbacks de arriba.
  }

  return (
    <main className="shell">
      <div className="hero-login">
        <p className="eyebrow">POS multi-empresas</p>
        <h1>Cada empresa en su propio silo</h1>
        <p className="lede">
          Entras a una cadena. Ves solo su catálogo, su caja y sus ventas. La
          otra empresa no existe para esa sesión.
        </p>
        <HomeClient
          empresas={empresas}
          demoHints={demoHints}
          setupNeedsSecret={setup.needsSecret}
          setupAvailable={setup.available}
          setupReason={setup.reason}
        />
      </div>
    </main>
  );
}
