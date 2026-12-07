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

function useDebug(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      setOn(new URLSearchParams(window.location.search).has("debug"));
    } catch {
      setOn(false);
    }
  }, []);
  return on;
}

export function HomeClient() {
  const debug = useDebug();
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [list, setList] = useState<Tienda[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);
  const [bootMs, setBootMs] = useState<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSplashDone(true), AMC_SPLASH_MS + 500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const started = performance.now();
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
        setBootMs(Math.round(performance.now() - started));
        // No redirigir a /caja desde aquí (evita bucle home↔caja).
        setBoot({ ...data, signedIn: false });
        setList(Array.isArray(data.tiendas) ? data.tiendas : []);
      } catch (err) {
        window.clearTimeout(failSafe);
        setBootMs(Math.round(performance.now() - started));
        setError(
          err instanceof Error
            ? `No se pudo cargar (${err.message}). Recarga.`
            : "No se pudo cargar. Recarga la página.",
        );
      }
    })();

    return () => window.clearTimeout(failSafe);
  }, []);

  const appBody = (() => {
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
                const res = await fetch("/api/bootstrap", {
                  cache: "no-store",
                });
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
  })();

  return (
    <>
      {/* Capa app siempre en el DOM debajo del splash. El CSS oculta el splash aunque falle React. */}
      <div className="amc-app-layer" aria-hidden={!splashDone}>
        {appBody}
      </div>

      <div
        className={`amc-splash-layer${splashDone ? " is-done" : ""}`}
        aria-hidden={splashDone}
      >
        <LoadingAmconnected
          label="Armando amconnected…"
          onFinished={() => setSplashDone(true)}
        />
      </div>

      {debug ? (
        <pre className="amc-debug">
          {JSON.stringify(
            {
              splashDone,
              hasBoot: Boolean(boot),
              tiendas: list.length,
              bootMs,
              error,
              setup: boot?.setup ?? null,
            },
            null,
            2,
          )}
        </pre>
      ) : null}
    </>
  );
}
