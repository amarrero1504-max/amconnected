"use server";

import {
  cobrarVenta,
  findProductoPorCodigo,
  listProductosTenant,
  listVentasTenant,
  type CartLine,
} from "@/lib/tenant";

export async function getCatalogoAction() {
  try {
    return await listProductosTenant();
  } catch {
    return [];
  }
}

export async function buscarCodigoAction(codigo: string) {
  try {
    return await findProductoPorCodigo(codigo);
  } catch {
    return null;
  }
}

export async function cobrarAction(lines: CartLine[]) {
  try {
    const result = await cobrarVenta(lines);
    return { ok: true as const, ...result };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "No se pudo cobrar",
    };
  }
}

export async function getVentasAction() {
  try {
    return await listVentasTenant(15);
  } catch {
    return [];
  }
}
