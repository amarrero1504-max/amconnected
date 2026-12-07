import { HomeClient } from "@/components/home-client";

/** Pantalla de acceso estilo POS 3B: tienda + PIN, sin landing de marketing. */
export default function HomePage() {
  return (
    <main className="login-shell">
      <div className="login-shell-deco" aria-hidden />
      <HomeClient />
    </main>
  );
}
