"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LoginForm } from "@/components/login-form";
import { SetupTest } from "@/components/setup-test";

type Empresa = { slug: string; nombre: string };

type Bootstrap = {
  ok: boolean;
  signedIn: boolean;
  empresas: Empresa[];
  demoHints?: { norte?: string; sur?: string } | null;
  setup: {
    needsSecret: boolean;
    available: boolean;
    reason?: string;
  };
};

export function HomeClient() {
  const router = useRouter();
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [list, setList] = useState<Empresa[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/bootstrap", { cache: "no-store" });
        const data = (await res.json()) as Bootstrap;
        if (cancelled) return;
        if (data.signedIn) {
          router.replace("/caja");
          return;
        }
        setBoot(data);
        setList(data.empresas ?? []);
      } catch {
        if (!cancelled) {
          setError("No se pudo cargar. Recarga la página.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (error) {
    return (
      <div className="login-form">
        <p className="error">{error}</p>
        <button
          type="button"
          className="primary"
          onClick={() => window.location.reload()}
        >
          Recargar
        </button>
      </div>
    );
  }

  if (!boot) {
    return (
      <div className="login-form">
        <p className="muted">Cargando…</p>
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
          setList([
            { slug: "norte", nombre: "Abarrotes Norte" },
            { slug: "sur", nombre: "Mini Market Sur" },
          ]);
        }}
      />
    );
  }

  return (
    <LoginForm
      empresas={list}
      demoHints={boot.demoHints}
      needsSetupSecret={boot.setup.needsSecret}
    />
  );
}
