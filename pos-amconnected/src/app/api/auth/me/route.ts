import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return Response.json({ ok: false, signedIn: false }, { status: 401 });
  }
  return Response.json({ ok: true, signedIn: true, session });
}
