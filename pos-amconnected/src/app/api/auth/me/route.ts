import { getVerifiedSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) {
    return Response.json({ ok: false, signedIn: false }, { status: 401 });
  }
  return Response.json({
    ok: true,
    signedIn: true,
    session: {
      userId: session.userId,
      nombre: session.nombre,
      rol: session.rol,
      sucursalId: session.sucursalId,
      empresaId: session.empresaId || null,
      empresaSlug: session.empresaSlug || null,
      empresaNombre: session.empresaNombre || null,
      esAdminPrincipal: Boolean(session.esAdminPrincipal),
    },
  });
}
