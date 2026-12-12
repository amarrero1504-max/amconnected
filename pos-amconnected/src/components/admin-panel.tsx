"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

type Plan = {
  id: string;
  codigo: string;
  nombre: string;
  maxSucursales: number;
  maxUsuarios: number;
  precioCentavosMes: number;
  diasPrueba: number;
};

type Empresa = {
  id: string;
  slug: string;
  nombre: string;
  planCodigo: string | null;
  planNombre: string | null;
  estado: string | null;
  venceEn: string | null;
  sucursales: number;
  usuarios: number;
  vigente: boolean;
};

function money(centavos: number) {
  return (centavos / 100).toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  });
}

export function AdminPanel({ needsSecret }: { needsSecret: boolean }) {
  const [setupSecret, setSetupSecret] = useState("");
  const [unlocked, setUnlocked] = useState(!needsSecret);
  const [booting, setBooting] = useState(!needsSecret);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [createdPin, setCreatedPin] = useState<{
    empresa: string;
    admin: string;
    pin: string;
    slug: string;
  } | null>(null);
  const [resetPin, setResetPin] = useState<{
    empresa: string;
    admin: string;
    pin: string;
  } | null>(null);

  const [nombre, setNombre] = useState("");
  const [slug, setSlug] = useState("");
  const [planCodigo, setPlanCodigo] = useState("basico");
  const [adminNombre, setAdminNombre] = useState("Admin");

  const secretParam = needsSecret ? setupSecret : "local-dev-bypass";

  async function loadAll(secret: string) {
    const q = encodeURIComponent(secret);
    const [planesRes, empresasRes] = await Promise.all([
      fetch(`/api/admin/planes?setupSecret=${q}`, { cache: "no-store" }),
      fetch(`/api/admin/empresas?setupSecret=${q}`, { cache: "no-store" }),
    ]);
    const planesData = (await planesRes.json()) as {
      ok?: boolean;
      error?: string;
      planes?: Plan[];
    };
    const empresasData = (await empresasRes.json()) as {
      ok?: boolean;
      error?: string;
      empresas?: Empresa[];
    };
    if (!planesRes.ok || !planesData.ok) {
      throw new Error(planesData.error ?? "No se pudieron cargar los planes.");
    }
    if (!empresasRes.ok || !empresasData.ok) {
      throw new Error(
        empresasData.error ?? "No se pudieron cargar las empresas.",
      );
    }
    setPlanes(planesData.planes ?? []);
    setEmpresas(empresasData.empresas ?? []);
    if (planesData.planes?.[0] && !planCodigo) {
      setPlanCodigo(planesData.planes[0].codigo);
    }
  }

  function unlock() {
    setError(null);
    startTransition(async () => {
      try {
        await loadAll(secretParam);
        setUnlocked(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Clave incorrecta.");
        setUnlocked(false);
      }
    });
  }

  useEffect(() => {
    if (!needsSecret) {
      startTransition(async () => {
        try {
          await loadAll("local-dev-bypass");
          setUnlocked(true);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Error al cargar.");
        } finally {
          setBooting(false);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsSecret]);

  function crearEmpresa(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreatedPin(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/empresas", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            setupSecret: secretParam,
            nombre,
            slug: slug || undefined,
            planCodigo,
            adminNombre,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          empresa?: { nombre: string; slug: string };
          admin?: { nombre: string; pin: string };
        };
        if (!res.ok || !data.ok || !data.empresa || !data.admin) {
          setError(data.error ?? "No se pudo crear la empresa.");
          return;
        }
        setCreatedPin({
          empresa: data.empresa.nombre,
          admin: data.admin.nombre,
          pin: data.admin.pin,
          slug: data.empresa.slug,
        });
        setNombre("");
        setSlug("");
        await loadAll(secretParam);
      } catch {
        setError("No se pudo contactar el servidor.");
      }
    });
  }

  function renovar(empresaId: string, plan?: string | null) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/suscripciones", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            setupSecret: secretParam,
            empresaId,
            planCodigo: plan || undefined,
            meses: 1,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          setError(data.error ?? "No se pudo renovar.");
          return;
        }
        await loadAll(secretParam);
      } catch {
        setError("No se pudo contactar el servidor.");
      }
    });
  }

  function regenerarPinAdmin(slugEmpresa: string, nombreEmpresa: string) {
    setError(null);
    setResetPin(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/reset-pin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            setupSecret: secretParam,
            empresa: slugEmpresa,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          empresa?: string;
          admin?: string;
          cajero?: string;
          pin?: string;
        };
        if (!res.ok || !data.ok || !data.pin) {
          setError(
            data.error ??
              `No se pudo regenerar el PIN de ${nombreEmpresa}.`,
          );
          return;
        }
        setResetPin({
          empresa: data.empresa || nombreEmpresa,
          admin: data.admin || data.cajero || "Admin",
          pin: data.pin,
        });
      } catch {
        setError("No se pudo contactar el servidor.");
      }
    });
  }

  if (booting) {
    return (
      <div className="login-card">
        <p className="muted">Cargando panel…</p>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="login-card">
        <p className="login-brand-mark">ADMIN</p>
        <h1 className="login-title">Empresas y suscripciones</h1>
        <p className="brand-credit">By: A.Marrero</p>
        <p className="login-sub muted">
          Usa la misma clave <code>SETUP_SECRET</code> para crear empresas y
          renovar planes. El POS completo (módulos 3B) sigue en{" "}
          <Link href="/app/" className="linkish">
            /app/
          </Link>
          .
        </p>
        <label className="login-field muted">
          Clave de setup
          <input
            type="password"
            autoComplete="off"
            value={setupSecret}
            onChange={(e) => setSetupSecret(e.target.value)}
            placeholder="SETUP_SECRET"
            minLength={16}
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button
          type="button"
          className="primary login-btn-block"
          disabled={pending || setupSecret.trim().length < 16}
          onClick={unlock}
        >
          {pending ? "Entrando…" : "Entrar al panel"}
        </button>
        <p className="muted login-hint-sm">
          <Link href="/app/" className="linkish">
            Volver al POS
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-bar">
        <div>
          <p className="login-brand-mark">ADMIN</p>
          <h1 className="admin-title">Empresas y suscripciones</h1>
          <p className="muted">
            Crea cadenas nuevas y renueva su plan. Los módulos del POS 3B no se
            modifican: cada empresa entra por su portal y opera en{" "}
            <Link href="/app/" className="linkish">
              /app/
            </Link>
            .
          </p>
        </div>
        <Link href="/app/" className="ghost">
          Ir al POS
        </Link>
      </header>

      {error ? <p className="error">{error}</p> : null}

      {createdPin ? (
        <div className="panel flash-panel">
          <p className="flash">
            Empresa creada. Guarda el PIN; solo se muestra ahora.
          </p>
          <p>
            <strong>{createdPin.empresa}</strong> — {createdPin.admin} · PIN{" "}
            <code>{createdPin.pin}</code>
          </p>
          <p className="muted">
            Portal:{" "}
            <Link href={`/e/${createdPin.slug}`} className="linkish">
              /e/{createdPin.slug}
            </Link>
          </p>
        </div>
      ) : null}

      {resetPin ? (
        <div className="panel flash-panel">
          <p className="flash">
            PIN de admin regenerado (guárdalo; solo se muestra ahora):
          </p>
          <p>
            <strong>{resetPin.empresa}</strong> — {resetPin.admin} · PIN{" "}
            <code style={{ fontSize: "1.25rem" }}>{resetPin.pin}</code>
          </p>
        </div>
      ) : null}

      <section className="panel">
        <h2>Crear empresa</h2>
        <form onSubmit={crearEmpresa} className="admin-form">
          <label className="login-field muted">
            Nombre
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Abarrotes Del Centro"
              required
              minLength={2}
              maxLength={80}
            />
          </label>
          <label className="login-field muted">
            Slug (opcional)
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="del-centro"
              maxLength={40}
            />
          </label>
          <label className="login-field muted">
            Admin
            <input
              value={adminNombre}
              onChange={(e) => setAdminNombre(e.target.value)}
              placeholder="Admin"
              maxLength={60}
            />
          </label>
          <label className="login-field muted">
            Plan
            <select
              className="select"
              value={planCodigo}
              onChange={(e) => setPlanCodigo(e.target.value)}
              required
            >
              {planes.map((p) => (
                <option key={p.codigo} value={p.codigo}>
                  {p.nombre} · {p.maxSucursales} tiendas ·{" "}
                  {money(p.precioCentavosMes)}/mes · {p.diasPrueba} días
                  prueba
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="primary login-btn-block"
            disabled={pending || nombre.trim().length < 2}
          >
            {pending ? "Creando…" : "Crear empresa"}
          </button>
        </form>
      </section>

      <section className="panel">
        <h2>Planes</h2>
        <ul className="admin-list">
          {planes.map((p) => (
            <li key={p.id}>
              <strong>{p.nombre}</strong>
              <span className="muted">
                {p.maxSucursales} tiendas · {p.maxUsuarios} usuarios ·{" "}
                {money(p.precioCentavosMes)}/mes
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Empresas</h2>
        <ul className="admin-list empresas">
          {empresas.map((e) => (
            <li key={e.id}>
              <div>
                <strong>{e.nombre}</strong>
                <span className="muted">
                  <Link href={`/e/${e.slug}`} className="linkish">
                    /e/{e.slug}
                  </Link>
                  {" · "}
                  {e.planNombre ?? "sin plan"} · {e.estado ?? "—"}
                  {e.venceEn
                    ? ` · vence ${new Date(e.venceEn).toLocaleDateString("es-MX")}`
                    : ""}
                  {` · ${e.usuarios} usuarios`}
                </span>
                {!e.vigente ? (
                  <span className="badge-warn">Sin acceso</span>
                ) : (
                  <span className="badge-ok">Vigente</span>
                )}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                <button
                  type="button"
                  className="btn-gold"
                  disabled={pending}
                  onClick={() => renovar(e.id, e.planCodigo)}
                >
                  Renovar 1 mes
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={pending}
                  onClick={() => regenerarPinAdmin(e.slug, e.nombre)}
                >
                  Nuevo PIN admin
                </button>
              </div>
            </li>
          ))}
          {empresas.length === 0 ? (
            <li className="muted">Aún no hay empresas.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
