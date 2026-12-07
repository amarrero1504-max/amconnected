import { redirect } from "next/navigation";
import { CajaPos } from "@/components/caja-pos";
import { ensureDemoSeed, ensureSchema } from "@/lib/db";
import { getSession } from "@/lib/session";

export default async function CajaPage() {
  try {
    await ensureSchema();
    await ensureDemoSeed();
  } catch {
    // Si la DB falla un momento, igual intentamos leer la sesión.
  }

  const session = await getSession();
  if (!session) redirect("/");

  return (
    <main className="shell wide">
      <CajaPos
        empresaNombre={session.empresaNombre}
        sucursalNombre={session.sucursalNombre}
        usuarioNombre={session.usuarioNombre}
      />
    </main>
  );
}
