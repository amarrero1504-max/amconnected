import { HomeClient } from "@/components/home-client";
import { loadBootstrap } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

/** Pantalla de acceso estilo POS 3B: tienda + PIN, sin landing de marketing. */
export default async function HomePage() {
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
        }}
      />
    </main>
  );
}
