"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Empresa = { slug: string; nombre: string };

export function LoginForm({
  empresas,
  demoHints,
}: {
  empresas: Empresa[];
  demoHints?: { norte?: string; sur?: string } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState(empresas[0]?.slug ?? "");
  const [pin, setPin] = useState("");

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

  return (
    <form onSubmit={onSubmit} className="login-form">
      <label className="field">
        <span>Empresa</span>
        <select
          name="empresa"
          required
          value={empresa}
          onChange={(e) => setEmpresa(e.target.value)}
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
      ) : (
        <p className="muted">
          Elige tu empresa e ingresa el PIN que te asignó el administrador.
        </p>
      )}
    </form>
  );
}
