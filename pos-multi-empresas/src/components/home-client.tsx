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

const BOOT_TIMEOUT_MS = 12000;
const MIN_SPLASH_MS = 1200;

export function HomeClient() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [list, setList] = useState<Tienda[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);
  const [goingCaja, setGoingCaja] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSplashDone(true), MIN_SPLASH_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();

    // Failsafe: si por cualquier razón no llega boot, soltar error (no splash eterno).
    const failSafe = window.setTimeout(() => {
      if (cancelled) return;
      setError((prev) => prev ?? "La carga tardó demasiado. Recarga la página.");
    }, BOOT_TIMEOUT_MS);

    const timeoutAbort = window.setTimeout(() => ac.abort(), BOOT_TIMEOUT_MS);

    (async () => {
      try {
        const res = await fetch("/api/bootstrap", {
          cache: "no-store",
          signal: ac.signal,
        });
        if (!res.ok) {
          throw new Error(`bootstrap ${res.status}`);
        }
        const data = (await res.json()) as Bootstrap;
        if (cancelled) return;

        if (data.signedIn) {
          // No dejar boot=null (splash infinito). Navegación dura evita bucles raros.
          setGoingCaja(true);
          window.location.replace("/caja");
          return;
        }

        setBoot(data);
        setList(Array.isArray(data.tiendas) ? data.tiendas : []);
      } catch (err) {
        if (cancelled) return;
        const aborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError");
        setError(
          aborted
            ? "La carga tardó demasiado. Revisa la conexión y recarga."
            : "No se pudo cargar. Recarga la página.",
        );
      } finally {
        window.clearTimeout(timeoutAbort);
        window.clearTimeout(failSafe);
      }
    })();

    return () => {
      cancelled = true;
      // No abortar el fetch aquí: en Strict Mode el cleanup mataba la petición
      // real y el splash se quedaba armando para siempre.
      window.clearTimeout(timeoutAbort);
      window.clearTimeout(failSafe);
    };
  }, []);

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

  if (goingCaja || !boot || !splashDone) {
    return (
      <LoadingAmconnected
        label={goingCaja ? "Entrando a caja…" : "Armando amconnected…"}
      />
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
