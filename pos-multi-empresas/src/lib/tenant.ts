import "server-only";

import { sql, withTransaction } from "./db";
import { getSession, type PosSession } from "./session";
import { assertSuscripcionVigente } from "./suscripciones";

export class TenantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantError";
  }
}

/** Toda operación de negocio pasa por aquí: sin empresa de sesión, no hay datos. */
export async function requireTenant(): Promise<PosSession> {
  const session = await getSession();
  if (!session) {
    throw new TenantError("Sesión requerida");
  }

  // Revalida que el usuario siga activo en ESA empresa (sesión no forjada/stale).
  const rows = await sql<{ id: string }>(
    `select id from usuarios
     where id = $1 and empresa_id = $2 and sucursal_id = $3 and activo = true
     limit 1`,
    [session.usuarioId, session.empresaId, session.sucursalId],
  );
  if (!rows[0]) {
    throw new TenantError("Sesión inválida para esta empresa");
  }
  return session;
}

export async function listProductosTenant() {
  const t = await requireTenant();
  return sql<{
    id: string;
    codigo: string;
    nombre: string;
    precio_centavos: number;
    stock: number;
  }>(
    `select id, codigo, nombre, precio_centavos, stock
     from productos
     where empresa_id = $1 and activo = true
     order by nombre`,
    [t.empresaId],
  );
}

export async function findProductoPorCodigo(codigo: string) {
  const t = await requireTenant();
  const rows = await sql<{
    id: string;
    codigo: string;
    nombre: string;
    precio_centavos: number;
    stock: number;
  }>(
    `select id, codigo, nombre, precio_centavos, stock
     from productos
     where empresa_id = $1 and codigo = $2 and activo = true
     limit 1`,
    [t.empresaId, codigo.trim()],
  );
  return rows[0] ?? null;
}

export type CartLine = { productoId: string; cantidad: number };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeLines(lines: CartLine[]): CartLine[] {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new TenantError("El carrito está vacío");
  }
  if (lines.length > 100) {
    throw new TenantError("Demasiados renglones en el ticket");
  }

  const merged = new Map<string, number>();
  for (const line of lines) {
    if (!line || !UUID_RE.test(line.productoId)) {
      throw new TenantError("Producto inválido");
    }
    const cantidad = Number(line.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 999) {
      throw new TenantError("Cantidad inválida");
    }
    merged.set(line.productoId, (merged.get(line.productoId) ?? 0) + cantidad);
  }
  return [...merged.entries()].map(([productoId, cantidad]) => ({
    productoId,
    cantidad,
  }));
}

export async function cobrarVenta(lines: CartLine[]) {
  const t = await requireTenant();
  await assertSuscripcionVigente(t.empresaId);
  const normalized = normalizeLines(lines);

  return withTransaction(async (query) => {
    const items: {
      producto_id: string;
      cantidad: number;
      precio_centavos: number;
      subtotal_centavos: number;
    }[] = [];

    let total = 0;
    for (const line of normalized) {
      const rows = await query<{
        id: string;
        precio_centavos: number;
        stock: number;
        nombre: string;
      }>(
        `select id, precio_centavos, stock, nombre
         from productos
         where empresa_id = $1 and id = $2 and activo = true
         limit 1
         for update`,
        [t.empresaId, line.productoId],
      );
      const product = rows[0];
      if (!product) {
        throw new TenantError("Producto no pertenece a esta empresa");
      }
      if (product.stock < line.cantidad) {
        throw new TenantError(`Sin stock suficiente: ${product.nombre}`);
      }
      const subtotal = product.precio_centavos * line.cantidad;
      total += subtotal;
      items.push({
        producto_id: product.id,
        cantidad: line.cantidad,
        precio_centavos: product.precio_centavos,
        subtotal_centavos: subtotal,
      });
    }

    const ventaRows = await query<{ id: string }>(
      `insert into ventas (empresa_id, sucursal_id, usuario_id, total_centavos)
       values ($1, $2, $3, $4)
       returning id`,
      [t.empresaId, t.sucursalId, t.usuarioId, total],
    );
    const ventaId = ventaRows[0]!.id;

    for (const item of items) {
      await query(
        `insert into venta_items
          (empresa_id, venta_id, producto_id, cantidad, precio_centavos, subtotal_centavos)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          t.empresaId,
          ventaId,
          item.producto_id,
          item.cantidad,
          item.precio_centavos,
          item.subtotal_centavos,
        ],
      );
      const updated = await query<{ id: string }>(
        `update productos
         set stock = stock - $3
         where empresa_id = $1 and id = $2 and stock >= $3
         returning id`,
        [t.empresaId, item.producto_id, item.cantidad],
      );
      if (!updated[0]) {
        throw new TenantError("No se pudo descontar el stock");
      }
    }

    return { ventaId, totalCentavos: total };
  });
}

export async function listVentasTenant(limit = 20) {
  const t = await requireTenant();
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  return sql<{
    id: string;
    total_centavos: number;
    creada_en: string;
    cajero: string;
  }>(
    `select v.id, v.total_centavos, v.creada_en::text, u.nombre as cajero
     from ventas v
     join usuarios u on u.id = v.usuario_id and u.empresa_id = v.empresa_id
     where v.empresa_id = $1
     order by v.creada_en desc
     limit $2`,
    [t.empresaId, safeLimit],
  );
}
