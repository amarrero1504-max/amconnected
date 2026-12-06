"use server";

import { redirect } from "next/navigation";
import { ensureDemoSeed, sql } from "@/lib/db";
import { verifyPin } from "@/lib/pin";
import { clearSession, setSession } from "@/lib/session";

export type LoginState = { error?: string };

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  await ensureDemoSeed();

  const empresaSlug = String(formData.get("empresa") ?? "").trim();
  const pin = String(formData.get("pin") ?? "").trim();

  if (!empresaSlug || !pin) {
    return { error: "Elige empresa y escribe tu PIN." };
  }

  const empresas = await sql<{ id: string; nombre: string }>(
    `select id, nombre from empresas where slug = $1 and activa = true limit 1`,
    [empresaSlug],
  );
  const empresa = empresas[0];
  if (!empresa) {
    return { error: "Empresa no encontrada." };
  }

  // Solo usuarios de ESA empresa. El PIN de otra cadena no entra aquí.
  const usuarios = await sql<{
    id: string;
    nombre: string;
    pin_hash: string;
    rol: "cajero" | "admin";
    sucursal_id: string;
    sucursal_nombre: string;
  }>(
    `select u.id, u.nombre, u.pin_hash, u.rol, u.sucursal_id, s.nombre as sucursal_nombre
     from usuarios u
     join sucursales s on s.id = u.sucursal_id and s.empresa_id = u.empresa_id
     where u.empresa_id = $1 and u.activo = true`,
    [empresa.id],
  );

  let matched: (typeof usuarios)[number] | null = null;
  for (const user of usuarios) {
    if (await verifyPin(pin, user.pin_hash)) {
      matched = user;
      break;
    }
  }

  if (!matched) {
    return { error: "PIN incorrecto para esta empresa." };
  }

  await setSession({
    empresaId: empresa.id,
    empresaNombre: empresa.nombre,
    usuarioId: matched.id,
    usuarioNombre: matched.nombre,
    sucursalId: matched.sucursal_id,
    sucursalNombre: matched.sucursal_nombre,
    rol: matched.rol,
  });

  redirect("/caja");
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/");
}

export async function listEmpresasDemo() {
  await ensureDemoSeed();
  return sql<{ slug: string; nombre: string }>(
    `select slug, nombre from empresas where activa = true order by nombre`,
  );
}
