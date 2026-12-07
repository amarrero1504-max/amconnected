import { redirect } from "next/navigation";
import { CajaPos } from "@/components/caja-pos";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function CajaPage() {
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
