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
  empresaSlug?: string | null;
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

export function HomeClient({
  initial,
  portalNote,
}: {
  initial: Bootstrap;
  portalNote?: string;
}) {
  const debug = useDebug();
  const [boot, setBoot] = useState<Bootstrap>(initial);
  const [list, setList] = useState<Tienda[]>(
    Array.isArray(initial.tiendas) ? initial.tiendas : [],
  );
  const [error, setError] = useState<string | null>(
    initial.ok || initial.tiendas.length > 0
      ? null
      : (initial.setup.reason ?? null),
  );
  const [splashDone, setSplashDone] = useState(false);
  const empresaSlug = initial.empresaSlug ?? null;

  useEffect(() => {
    const finish = () => setSplashDone(true);
    const t = window.setTimeout(finish, Math.min(AMC_SPLASH_MS + 300, 2200));
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (list.length > 0) return;

    const ac = new AbortController();
    const kill = window.setTimeout(() => ac.abort(), 5000);
    const q = empresaSlug
      ? `?empresa=${encodeURIComponent(empresaSlug)}`
      : "";

    void (async () => {
      try {
        const res = await fetch(`/api/bootstrap${q}`, {
          cache: "no-store",
          signal: ac.signal,
        });
        if (!res.ok) throw new Error(`bootstrap ${res.status}`);
        const data = (await res.json()) as Bootstrap;
        setBoot({ ...data, signedIn: false, empresaSlug });
        setList(Array.isArray(data.tiendas) ? data.tiendas : []);
      } catch (err) {
        if (ac.signal.aborted) {
          setError((prev) => prev ?? "La carga tardó demasiado. Recarga.");
        } else {
          setError(
            err instanceof Error
              ? `No se pudo cargar (${err.message}). Recarga.`
              : "No se pudo cargar. Recarga la página.",
          );
        }
      } finally {
        window.clearTimeout(kill);
      }
    })();

    return () => {
      ac.abort();
      window.clearTimeout(kill);
    };
  }, [list.length, empresaSlug]);

  const appBody = (() => {
    if (error && list.length === 0 && !boot.setup.available) {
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
    if (list.length === 0) {
      return (
        <SetupTest
          needsSecret={boot.setup.needsSecret}
          available={boot.setup.available}
          unavailableReason={boot.setup.reason ?? error ?? undefined}
          onDone={() => {
            void (async () => {
              try {
                const q = empresaSlug
                  ? `?empresa=${encodeURIComponent(empresaSlug)}`
                  : "";
                const res = await fetch(`/api/bootstrap${q}`, {
                  cache: "no-store",
                });
                const data = (await res.json()) as Bootstrap;
                setBoot({ ...data, signedIn: false, empresaSlug });
                setList(Array.isArray(data.tiendas) ? data.tiendas : []);
                setError(null);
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
        empresaScoped={Boolean(empresaSlug)}
        portalNote={portalNote}
      />
    );
  })();

  return (
    <>
      <div className="amc-app-layer" aria-hidden={!splashDone}>
        {appBody}
      </div>

      {!splashDone ? (
        <div
          className="amc-splash-layer"
          aria-hidden
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) setSplashDone(true);
          }}
        >
          <LoadingAmconnected
            label="Armando amconnected…"
            onFinished={() => setSplashDone(true)}
          />
        </div>
      ) : null}

      {debug ? (
        <pre className="amc-debug">
          {JSON.stringify(
            {
              splashDone,
              tiendas: list.length,
              empresaSlug,
              error,
              ssrTiendas: initial.tiendas?.length ?? 0,
            },
            null,
            2,
          )}
        </pre>
      ) : null}
    </>
  );
}
