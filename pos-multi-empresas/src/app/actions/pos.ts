"use server";

import {
  cobrarVenta,
  findProductoPorCodigo,
  listProductosTenant,
  listVentasTenant,
  type CartLine,
} from "@/lib/tenant";

export async function getCatalogoAction() {
  return listProductosTenant();
}

export async function buscarCodigoAction(codigo: string) {
  return findProductoPorCodigo(codigo);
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
  return listVentasTenant(15);
}
