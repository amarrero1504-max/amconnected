import Link from "next/link";
import { HomeClient } from "@/components/home-client";
import { loadBootstrap } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

/** Enlace privado por empresa: solo ve sus sucursales. */
export default async function EmpresaLoginPage({ params }: Props) {
  const { slug: raw } = await params;
  const slug = decodeURIComponent(raw).trim().toLowerCase();
  const boot = await loadBootstrap(slug);

  if (!boot.tiendas.length) {
    return (
      <main className="login-shell">
        <div className="login-shell-deco" aria-hidden />
        <div className="login-card">
          <div className="login-card-accent" aria-hidden />
          <p className="login-brand-mark">POS</p>
          <h1 className="login-title">Enlace no válido</h1>
          <p className="brand-credit">By: A.Marrero</p>
          <p className="login-sub muted">
            No hay una empresa activa con el código{" "}
            <code>{slug || "—"}</code>, o la suscripción venció. Pide un enlace
            nuevo a quien te vendió el POS.
          </p>
          <p className="muted login-hint">
            <Link href="/" className="linkish">
              Volver
            </Link>
          </p>
        </div>
      </main>
    );
  }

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
          empresaSlug: slug,
        }}
      />
    </main>
  );
}
