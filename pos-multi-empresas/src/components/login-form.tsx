"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";

type Empresa = { slug: string; nombre: string };

const initial: LoginState = {};

export function LoginForm({
  empresas,
  demoHints,
}: {
  empresas: Empresa[];
  demoHints?: { norte?: string; sur?: string } | null;
}) {
  const [state, action, pending] = useActionState(loginAction, initial);

  return (
    <form action={action} className="login-form">
      <label className="field">
        <span>Empresa</span>
        <select name="empresa" required defaultValue={empresas[0]?.slug ?? ""}>
          {empresas.map((e) => (
            <option key={e.slug} value={e.slug}>
              {e.nombre}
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
        />
      </label>

      {state.error ? <p className="error">{state.error}</p> : null}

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
