"use client";

import { useState, useTransition } from "react";
import { setupTestEmpresasAction } from "@/app/actions/auth";

type Demo = {
  norte: { empresa: string; cajero: string; pin: string };
  sur: { empresa: string; cajero: string; pin: string };
};

export function SetupTest({
  onDone,
  needsSecret,
  available,
  unavailableReason,
}: {
  onDone: () => void;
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
        const result = await setupTestEmpresasAction(setupSecret);
        if (!result.ok) {
          setError(result.error ?? "Error");
          return;
        }
        setDemo(result.demo);
      } catch {
        setError(
          "Error del servidor al preparar la prueba. Espera unos segundos y reintenta (a veces ocurre durante un redeploy).",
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
          Entra con una empresa, cobra algo, sal y prueba la otra: no debe ver
          esa venta.
        </p>
        <button type="button" className="primary" onClick={onDone}>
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
            placeholder="SETUP_SECRET de la app"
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
