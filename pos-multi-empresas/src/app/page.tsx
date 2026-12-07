import Link from "next/link";
import { HomeClient } from "@/components/home-client";
import { loadBootstrap } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

/**
 * Raíz pública: no lista todas las empresas (aislamiento SaaS).
 * En local demo sí muestra un acceso de prueba; en producción pide el enlace /e/slug.
 */
export default async function HomePage() {
  const isLocalDemo =
    !process.env.DATABASE_URL?.trim() &&
    process.env.ALLOW_DEMO_SEED?.trim() !== "0";

  if (isLocalDemo) {
    const boot = await loadBootstrap();
    return (
      <main className="login-shell">
        <div className="login-shell-deco" aria-hidden />
        <HomeClient
          initial={{
            ok: boot.ok,
            signedIn: false,
            tiendas: boot.tiendas,
            demoHints: boot.demoHints,
            setup: boot.setup,
            empresaSlug: null,
          }}
          portalNote="Demo local: prueba también /e/norte o /e/sur (así le das el enlace a cada cliente)."
        />
      </main>
    );
  }

  return (
    <main className="login-shell">
      <div className="login-shell-deco" aria-hidden />
      <div className="login-card">
        <div className="login-card-accent" aria-hidden />
        <p className="login-brand-mark">POS</p>
        <h1 className="login-title">amconnected</h1>
        <p className="brand-credit">By: A.Marrero</p>
        <p className="login-sub muted">
          Cada tienda entra con su propio enlace. Si eres cliente, abre el link
          que te compartieron (termina en <code>/e/tu-empresa</code>).
        </p>
        <p className="muted login-hint">
          ¿Administras suscripciones?{" "}
          <Link href="/admin" className="linkish">
            Panel admin
          </Link>
        </p>
      </div>
    </main>
  );
}
