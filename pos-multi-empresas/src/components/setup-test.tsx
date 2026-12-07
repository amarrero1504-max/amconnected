"use client";

import { useState, useTransition } from "react";

type Demo = {
  norte: { empresa: string; cajero: string; pin: string };
  sur: { empresa: string; cajero: string; pin: string };
};

type SetupResponse =
  | { ok: true; demo: Demo }
  | { ok: false; error?: string };

export function SetupTest({
  onDone,
  needsSecret,
  available,
  unavailableReason,
}: {
  onDone: (demo?: Demo) => void;
  needsSecret: boolean;
  available: boolean;
  unavailableReason?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [setupSecret, setSetupSecret] = useState("");

  function run() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/setup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ setupSecret }),
        });
        const data = (await res.json().catch(() => null)) as SetupResponse | null;
        if (!data || typeof data !== "object") {
          setError(
            `Error del servidor (${res.status}). Recarga la página e inténtalo de nuevo.`,
          );
          return;
        }
        if (!data.ok) {
          setError(data.error ?? "No se pudo crear la prueba");
          return;
        }
        setDemo(data.demo);
      } catch {
        setError(
          "No se pudo contactar el servidor. Espera unos segundos y reintenta.",
        );
      }
    });
  }

  if (demo) {
    return (
      <div className="login-form">
        <p className="flash">
          Prueba lista. Guarda estos PIN; solo se muestran ahora.
        </p>
        <p>
          <strong>{demo.norte.empresa}</strong> — {demo.norte.cajero} · PIN{" "}
          <code>{demo.norte.pin}</code>
        </p>
        <p>
          <strong>{demo.sur.empresa}</strong> — {demo.sur.cajero} · PIN{" "}
          <code>{demo.sur.pin}</code>
        </p>
        <p className="muted">
          Entra eligiendo la tienda, cobra algo, sal y prueba la otra cadena:
          no debe ver esa venta.
        </p>
        <button type="button" className="primary" onClick={() => onDone(demo)}>
          Ir al login
        </button>
      </div>
    );
  }

  if (!available) {
    return (
      <div className="login-form">
        <p className="muted">{unavailableReason}</p>
      </div>
    );
  }

  return (
    <div className="login-form">
      <p className="muted">
        La base está vacía. Crea dos empresas de prueba con PIN nuevos (no van
        en el código).
      </p>
      {needsSecret ? (
        <label className="field">
          <span>Clave de setup</span>
          <input
            type="password"
            autoComplete="off"
            value={setupSecret}
            onChange={(e) => setSetupSecret(e.target.value)}
            placeholder="La misma SETUP_SECRET de Secrets"
            required
            minLength={16}
          />
        </label>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      <button
        type="button"
        className="primary"
        disabled={pending || (needsSecret && setupSecret.trim().length < 16)}
        onClick={run}
      >
        {pending ? "Creando…" : "Preparar prueba"}
      </button>
    </div>
  );
}
