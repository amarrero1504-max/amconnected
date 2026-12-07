import { HomeClient } from "@/components/home-client";

/** Home sin cookies()/DB en el RSC: evita 500 del runtime de Next. */
export default function HomePage() {
  return (
    <main className="shell">
      <div className="hero-login">
        <p className="eyebrow">POS multi-empresas</p>
        <h1>Cada empresa en su propio silo</h1>
        <p className="lede">
          Entras a una cadena. Ves solo su catálogo, su caja y sus ventas. La
          otra empresa no existe para esa sesión.
        </p>
        <HomeClient />
      </div>
    </main>
  );
}
