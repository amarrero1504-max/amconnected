"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";

type Empresa = { slug: string; nombre: string };

const initial: LoginState = {};

export function LoginForm({ empresas }: { empresas: Empresa[] }) {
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
          placeholder="••••"
          required
          minLength={4}
          maxLength={8}
        />
      </label>

      {state.error ? <p className="error">{state.error}</p> : null}

      <button type="submit" disabled={pending} className="primary">
        {pending ? "Entrando…" : "Entrar a caja"}
      </button>

      <div className="hints">
        <p>
          <strong>Abarrotes Norte</strong> — Ana · PIN <code>1111</code>
        </p>
        <p>
          <strong>Mini Market Sur</strong> — Luis · PIN <code>2222</code>
        </p>
        <p className="muted">
          El mismo código <code>750001</code> existe en ambas empresas con precio
          y stock distintos. Una no ve la otra.
        </p>
      </div>
    </form>
  );
}
