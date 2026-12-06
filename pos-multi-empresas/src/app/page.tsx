import { redirect } from "next/navigation";
import { getLocalDemoHints, listEmpresasDemo } from "@/app/actions/auth";
import { LoginForm } from "@/components/login-form";
import { getSession } from "@/lib/session";

export default async function HomePage() {
  const session = await getSession();
  if (session) redirect("/caja");
  const [empresas, demoHints] = await Promise.all([
    listEmpresasDemo(),
    getLocalDemoHints(),
  ]);

  return (
    <main className="shell">
      <div className="hero-login">
        <p className="eyebrow">POS multi-empresas</p>
        <h1>Cada empresa en su propio silo</h1>
        <p className="lede">
          Entras a una cadena. Ves solo su catálogo, su caja y sus ventas. La
          otra empresa no existe para esa sesión.
        </p>
        {empresas.length === 0 ? (
          <p className="muted">
            No hay empresas cargadas. En producción se usan datos de la base;
            en local arranca con ALLOW_DEMO_SEED=1.
          </p>
        ) : (
          <LoginForm empresas={empresas} demoHints={demoHints} />
        )}
      </div>
    </main>
  );
}
