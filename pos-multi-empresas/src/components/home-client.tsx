"use client";

import { useRouter } from "next/navigation";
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

const BOOT_TIMEOUT_MS = 15000;
const MIN_SPLASH_MS = 1400;

export function HomeClient() {
  const router = useRouter();
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [list, setList] = useState<Tienda[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSplashDone(true), MIN_SPLASH_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    const timeout = window.setTimeout(() => ac.abort(), BOOT_TIMEOUT_MS);

    (async () => {
      try {
        const res = await fetch("/api/bootstrap", {
          cache: "no-store",
          signal: ac.signal,
        });
        const data = (await res.json()) as Bootstrap;
        if (cancelled) return;
        if (data.signedIn) {
          router.replace("/caja");
          return;
        }
        setBoot(data);
        setList(data.tiendas ?? []);
      } catch (err) {
        if (cancelled) return;
        const aborted =
          err instanceof DOMException && err.name === "AbortError";
        setError(
          aborted
            ? "La carga tardó demasiado. Revisa la conexión y recarga."
            : "No se pudo cargar. Recarga la página.",
        );
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
      window.clearTimeout(timeout);
    };
  }, [router]);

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

  if (!boot || !splashDone) {
    return <LoadingAmconnected label="Armando amconnected…" />;
  }

  if (list.length === 0) {
    return (
      <SetupTest
        needsSecret={boot.setup.needsSecret}
        available={boot.setup.available}
        unavailableReason={boot.setup.reason}
        onDone={() => {
          void (async () => {
            const res = await fetch("/api/bootstrap", { cache: "no-store" });
            const data = (await res.json()) as Bootstrap;
            setBoot(data);
            setList(data.tiendas ?? []);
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
