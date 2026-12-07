"use client";

import { useState, useTransition } from "react";
import { setupTestEmpresasAction } from "@/app/actions/auth";

type Demo = {
  norte: { empresa: string; cajero: string; pin: string };
  sur: { empresa: string; cajero: string; pin: string };
};

export function SetupTest({ onDone }: { onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<Demo | null>(null);

  function run() {
    setError(null);
    startTransition(async () => {
      const result = await setupTestEmpresasAction();
      if (!result.ok) {
        setError(result.error ?? "Error");
        return;
      }
      setDemo(result.demo);
    });
  }

  if (demo) {
    return (
      <div className="login-form">
        <p className="flash">Prueba lista. Guarda estos PIN; solo se muestran ahora.</p>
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

  return (
    <div className="login-form">
      <p className="muted">
        La base está vacía. Crea dos empresas de prueba con PIN nuevos (no van
        guardados en el código).
      </p>
      {error ? <p className="error">{error}</p> : null}
      <button type="button" className="primary" disabled={pending} onClick={run}>
        {pending ? "Creando…" : "Preparar prueba"}
      </button>
    </div>
  );
}
