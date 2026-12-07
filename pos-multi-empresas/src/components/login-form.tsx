"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Empresa = { slug: string; nombre: string };

export function LoginForm({
  empresas,
  demoHints,
  needsSetupSecret = true,
}: {
  empresas: Empresa[];
  demoHints?: { norte?: string; sur?: string } | null;
  needsSetupSecret?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState(empresas[0]?.slug ?? "");
  const [pin, setPin] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [setupSecret, setSetupSecret] = useState("");
  const [resetResult, setResetResult] = useState<{
    empresa: string;
    cajero: string;
    pin: string;
  } | null>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ empresa, pin }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          setError(data?.error ?? "No se pudo entrar.");
          return;
        }
        router.replace("/caja");
      } catch {
        setError("No se pudo contactar el servidor.");
      }
    });
  }

  function onReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResetResult(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/reset-pin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ empresa, setupSecret }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          empresa?: string;
          cajero?: string;
          pin?: string;
        } | null;
        if (!res.ok || !data?.ok || !data.pin || !data.empresa || !data.cajero) {
          setError(data?.error ?? "No se pudo resetear el PIN.");
          return;
        }
        setResetResult({
          empresa: data.empresa,
          cajero: data.cajero,
          pin: data.pin,
        });
        setPin(data.pin);
        setSetupSecret("");
      } catch {
        setError("No se pudo contactar el servidor.");
      }
    });
  }

  return (
    <div className="login-form">
      <form onSubmit={onSubmit}>
        <label className="field">
          <span>Empresa</span>
          <select
            name="empresa"
            required
            value={empresa}
            onChange={(e) => {
              setEmpresa(e.target.value);
              setResetResult(null);
            }}
          >
            {empresas.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.nombre}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>PIN del cajero</span>
          <input
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            placeholder="••••••"
            required
            minLength={6}
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
        </label>

        {error ? <p className="error">{error}</p> : null}

        <button type="submit" disabled={pending} className="primary">
          {pending ? "Entrando…" : "Entrar a caja"}
        </button>
      </form>

      <p className="muted">
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setShowReset((v) => !v);
            setError(null);
          }}
        >
          {showReset ? "Cancelar reset" : "Resetear PIN"}
        </button>
      </p>

      {showReset ? (
        <form onSubmit={onReset}>
          <p className="muted">
            Usa la misma clave <code>SETUP_SECRET</code> de los secretos de la
            app. Se genera un PIN nuevo para el cajero de la empresa elegida.
          </p>
          {needsSetupSecret ? (
            <label className="field">
              <span>Clave de setup</span>
              <input
                type="password"
                autoComplete="off"
                value={setupSecret}
                onChange={(e) => setSetupSecret(e.target.value)}
                placeholder="SETUP_SECRET"
                required
                minLength={16}
              />
            </label>
          ) : null}
          <button
            type="submit"
            className="primary"
            disabled={
              pending ||
              (needsSetupSecret && setupSecret.trim().length < 16)
            }
          >
            {pending ? "Reseteando…" : "Generar PIN nuevo"}
          </button>
        </form>
      ) : null}

      {resetResult ? (
        <div className="hints">
          <p className="flash">PIN nuevo (guárdalo; solo se muestra ahora):</p>
          <p>
            <strong>{resetResult.empresa}</strong> — {resetResult.cajero} · PIN{" "}
            <code>{resetResult.pin}</code>
          </p>
        </div>
      ) : null}

      {demoHints?.norte && demoHints?.sur ? (
        <div className="hints">
          <p className="muted">Solo entorno local (no se publica):</p>
          <p>
            <strong>Abarrotes Norte</strong> — Ana · PIN{" "}
            <code>{demoHints.norte}</code>
          </p>
          <p>
            <strong>Mini Market Sur</strong> — Luis · PIN{" "}
            <code>{demoHints.sur}</code>
          </p>
        </div>
      ) : !resetResult ? (
        <p className="muted">
          Elige tu empresa e ingresa el PIN. Si lo perdiste, usa Resetear PIN.
        </p>
      ) : null}
    </div>
  );
}
