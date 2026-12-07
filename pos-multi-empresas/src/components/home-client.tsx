"use client";

import { useEffect, useState } from "react";
import {
  AMC_SPLASH_MS,
  LoadingAmconnected,
} from "@/components/loading-amconnected";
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

export function HomeClient() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [list, setList] = useState<Tienda[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);

  // Failsafe absoluto: aunque falle onFinished, salir del splash.
  useEffect(() => {
    const t = window.setTimeout(() => setSplashDone(true), AMC_SPLASH_MS + 400);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const failSafe = window.setTimeout(() => {
      setError(
        (prev) => prev ?? "La carga tardó demasiado. Recarga la página.",
      );
    }, 12000);

    void (async () => {
      try {
        const res = await fetch("/api/bootstrap", { cache: "no-store" });
        if (!res.ok) throw new Error(`bootstrap ${res.status}`);
        const data = (await res.json()) as Bootstrap;
        window.clearTimeout(failSafe);

        // Nunca redirigir a /caja desde el splash: una sesión rota
        // (home→caja→/) deja “Armando amconnected…” para siempre.
        // Tras el splash siempre vamos al login.
        setBoot({ ...data, signedIn: false });
        setList(Array.isArray(data.tiendas) ? data.tiendas : []);
      } catch {
        window.clearTimeout(failSafe);
        setError("No se pudo cargar. Recarga la página.");
      }
    })();

    return () => window.clearTimeout(failSafe);
  }, []);

  if (!splashDone) {
    return (
      <LoadingAmconnected
        label="Armando amconnected…"
        onFinished={() => setSplashDone(true)}
      />
    );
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
              setBoot({ ...data, signedIn: false });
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
