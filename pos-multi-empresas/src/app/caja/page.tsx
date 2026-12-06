import { redirect } from "next/navigation";
import { CajaPos } from "@/components/caja-pos";
import { ensureDemoSeed } from "@/lib/db";
import { getSession } from "@/lib/session";

export default async function CajaPage() {
  await ensureDemoSeed();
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
