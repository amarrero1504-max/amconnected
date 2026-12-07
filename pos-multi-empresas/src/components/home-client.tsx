"use client";

import { useEffect, useState } from "react";
import { LoadingAmconnected } from "@/components/loading-amconnected";
import { LoginForm, type Tienda } from "@/components/login-form";
import { SetupTest } from "@/components/setup-test";

type Bootstrap = {
  ok: boolean;
  signedIn: boolean;
  tiendas: Tienda[];
  demoHints?: { norte?: string; sur?: string } | null;
  setup: {
    needsSecret: boolean;
    available: boolean;
    reason?: string;
  };
};

/** Tiempo para que las 11 letras choquen y se acomoden (delay + animación). */
const SPLASH_MS = 1600;

export function HomeClient() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [list, setList] = useState<Tienda[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);

  // El splash SIEMPRE termina por tiempo (no depende del fetch).
  useEffect(() => {
    const t = window.setTimeout(() => setSplashDone(true), SPLASH_MS);
    return () => window.clearTimeout(t);
  }, []);

  // Bootstrap en paralelo; no abortar ni descartar en Strict Mode.
  useEffect(() => {
    const failSafe = window.setTimeout(() => {
      setError(
        (prev) => prev ?? "La carga tardó demasiado. Recarga la página.",
      );
    }, 10000);

    void (async () => {
      try {
        const res = await fetch("/api/bootstrap", { cache: "no-store" });
        if (!res.ok) throw new Error(`bootstrap ${res.status}`);
        const data = (await res.json()) as Bootstrap;

        window.clearTimeout(failSafe);

        if (data.signedIn) {
          window.location.replace("/caja");
          return;
        }

        setBoot(data);
        setList(Array.isArray(data.tiendas) ? data.tiendas : []);
      } catch (err) {
        window.clearTimeout(failSafe);
        const aborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError");
        if (aborted) return;
        setError("No se pudo cargar. Recarga la página.");
      }
    })();

    return () => {
      window.clearTimeout(failSafe);
    };
  }, []);

  // 1) Primero el wordmark; cuando acaba el tiempo, salimos sí o sí.
  if (!splashDone) {
    return <LoadingAmconnected label="Armando amconnected…" />;
  }

  if (error) {
    return (
      <div className="login-card">
        <p className="error">{error}</p>
        <button
          type="button"
          className="primary login-btn-block"
          onClick={() => window.location.reload()}
        >
          Recargar
        </button>
      </div>
    );
  }

  // 2) Splash ya terminó: mostrar login (o setup) aunque el fetch aún llegue.
  if (!boot) {
    return (
      <div className="login-card">
        <p className="login-brand-mark">POS</p>
        <h1 className="login-title">Punto de venta</h1>
        <p className="brand-credit">By: A.Marrero</p>
        <p className="muted">Cargando tiendas…</p>
      </div>
    );
  }

  if (list.length === 0) {
    return (
      <SetupTest
        needsSecret={boot.setup.needsSecret}
        available={boot.setup.available}
        unavailableReason={boot.setup.reason}
        onDone={() => {
          void (async () => {
            try {
              const res = await fetch("/api/bootstrap", { cache: "no-store" });
              const data = (await res.json()) as Bootstrap;
              setBoot(data);
              setList(Array.isArray(data.tiendas) ? data.tiendas : []);
            } catch {
              setError("No se pudo recargar. Intenta de nuevo.");
            }
          })();
        }}
      />
    );
  }

  return (
    <LoginForm
      tiendas={list}
      demoHints={boot.demoHints}
      needsSetupSecret={boot.setup.needsSecret}
    />
  );
}
