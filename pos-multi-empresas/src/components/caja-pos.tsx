"use client";

import { useEffect, useState, useTransition } from "react";
import {
  buscarCodigoAction,
  cobrarAction,
  getCatalogoAction,
  getVentasAction,
} from "@/app/actions/pos";
import { logoutAction } from "@/app/actions/auth";

type Producto = {
  id: string;
  codigo: string;
  nombre: string;
  precio_centavos: number;
  stock: number;
};

type Linea = Producto & { cantidad: number };

type Venta = {
  id: string;
  total_centavos: number;
  creada_en: string;
  cajero: string;
};

function money(centavos: number) {
  return (centavos / 100).toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
  });
}

export function CajaPos({
  empresaNombre,
  sucursalNombre,
  usuarioNombre,
}: {
  empresaNombre: string;
  sucursalNombre: string;
  usuarioNombre: string;
}) {
  const [catalogo, setCatalogo] = useState<Producto[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [codigo, setCodigo] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function refresh() {
    startTransition(async () => {
      const [products, sales] = await Promise.all([
        getCatalogoAction(),
        getVentasAction(),
      ]);
      setCatalogo(products);
      setVentas(sales);
    });
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addProduct(product: Producto) {
    setCarrito((prev) => {
      const found = prev.find((l) => l.id === product.id);
      if (found) {
        return prev.map((l) =>
          l.id === product.id ? { ...l, cantidad: l.cantidad + 1 } : l,
        );
      }
      return [...prev, { ...product, cantidad: 1 }];
    });
    setMensaje(null);
  }

  async function onScan(e: React.FormEvent) {
    e.preventDefault();
    const product = await buscarCodigoAction(codigo);
    if (!product) {
      setMensaje("Código no encontrado en esta empresa.");
      return;
    }
    addProduct(product);
    setCodigo("");
  }

  function cobrar() {
    startTransition(async () => {
      const result = await cobrarAction(
        carrito.map((l) => ({ productoId: l.id, cantidad: l.cantidad })),
      );
      if (!result.ok) {
        setMensaje(result.error);
        return;
      }
      setCarrito([]);
      setMensaje(`Venta cobrada: ${money(result.totalCentavos)}`);
      refresh();
    });
  }

  const total = carrito.reduce(
    (sum, l) => sum + l.precio_centavos * l.cantidad,
    0,
  );

  return (
    <div className="caja">
      <header className="caja-bar">
        <div>
          <p className="brand">{empresaNombre}</p>
          <p className="meta">
            {sucursalNombre} · {usuarioNombre}
          </p>
        </div>
        <form action={logoutAction}>
          <button type="submit" className="ghost">
            Salir
          </button>
        </form>
      </header>

      <div className="caja-grid">
        <section className="panel">
          <h2>Catálogo de esta empresa</h2>
          <form onSubmit={onScan} className="scan">
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Código de barras"
              autoFocus
            />
            <button type="submit" className="primary">
              Agregar
            </button>
          </form>
          <ul className="product-list">
            {catalogo.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => addProduct(p)}>
                  <span>
                    <strong>{p.nombre}</strong>
                    <small>
                      {p.codigo} · stock {p.stock}
                    </small>
                  </span>
                  <em>{money(p.precio_centavos)}</em>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel cart">
          <h2>Ticket</h2>
          {carrito.length === 0 ? (
            <p className="muted">Sin productos todavía.</p>
          ) : (
            <ul className="cart-list">
              {carrito.map((l) => (
                <li key={l.id}>
                  <span>
                    {l.cantidad}× {l.nombre}
                  </span>
                  <span>{money(l.precio_centavos * l.cantidad)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          <button
            type="button"
            className="primary wide"
            disabled={pending || carrito.length === 0}
            onClick={cobrar}
          >
            Cobrar
          </button>
          {mensaje ? <p className="flash">{mensaje}</p> : null}
        </section>

        <section className="panel">
          <h2>Ventas de esta empresa</h2>
          <p className="muted">
            Solo aparecen tickets de {empresaNombre}. La otra cadena no existe
            en esta sesión.
          </p>
          <ul className="sales-list">
            {ventas.map((v) => (
              <li key={v.id}>
                <span>
                  {v.cajero} · {new Date(v.creada_en).toLocaleString("es-MX")}
                </span>
                <strong>{money(v.total_centavos)}</strong>
              </li>
            ))}
            {ventas.length === 0 ? (
              <li className="muted">Aún no hay ventas.</li>
            ) : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
