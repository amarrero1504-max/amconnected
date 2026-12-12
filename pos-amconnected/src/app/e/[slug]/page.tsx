import { redirect, notFound } from "next/navigation";
import { getEmpresaBySlug } from "@/lib/empresas";
import { assertSuscripcionVigente } from "@/lib/suscripciones";
import { setTenantCookie } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export default async function EmpresaPortalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const empresa = await getEmpresaBySlug(slug);
  if (!empresa) notFound();

  try {
    await assertSuscripcionVigente(empresa.id);
  } catch {
    redirect(`/admin?empresa=${encodeURIComponent(empresa.slug)}&vencida=1`);
  }

  await setTenantCookie(empresa.slug);
  // El SPA Aba3B completo vive intacto en /app/.
  redirect("/app/");
}
