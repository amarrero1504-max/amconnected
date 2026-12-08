"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { InputPin } from "@/components/input-pin";

export type Tienda = {
  id: string;
  codigo: string;
  nombre: string;
  empresaSlug: string;
  empresaNombre: string;
};

const TIENDA_FIJA_KEY = "pos_tienda_fija_id";

function etiquetaTienda(t: Tienda, scoped: boolean) {
  return scoped ? t.nombre : `${t.empresaNombre} · ${t.nombre}`;
}

export function LoginForm({
  tiendas,
  demoHints,
  needsSetupSecret = true,
  empresaScoped = false,
  portalNote,
}: {
  tiendas: Tienda[];
  demoHints?: { norte?: string; sur?: string } | null;
  needsSetupSecret?: boolean;
  /** true cuando entraron por /e/slug: solo sucursales de esa empresa. */
  empresaScoped?: boolean;
  portalNote?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sucursalId, setSucursalId] = useState(tiendas[0]?.id ?? "");
  const [tiendaFija, setTiendaFija] = useState(false);
  const [pin, setPin] = useState("");
  const [pinKey, setPinKey] = useState(0);
  const [showReset, setShowReset] = useState(false);
  const [setupSecret, setSetupSecret] = useState("");
  const [resetResult, setResetResult] = useState<{
    empresa: string;
    cajero: string;
    pin: string;
  } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TIENDA_FIJA_KEY);
      if (saved && tiendas.some((t) => t.id === saved)) {
        setSucursalId(saved);
        setTiendaFija(true);
      }
    } catch {
      // ignore
    }
  }, [tiendas]);

  const seleccionada = useMemo(
    () => tiendas.find((t) => t.id === sucursalId) ?? tiendas[0],
    [tiendas, sucursalId],
  );

  function fijarTienda() {
    if (!seleccionada) return;
    try {
      localStorage.setItem(TIENDA_FIJA_KEY, seleccionada.id);
      setTiendaFija(true);
      setError(null);
    } catch {
      setError("No se pudo fijar la tienda en este equipo.");
    }
  }

  function desbloquearTienda() {
    try {
      localStorage.removeItem(TIENDA_FIJA_KEY);
    } catch {
      // ignore
    }
    setTiendaFija(false);
  }

  function onLogin() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sucursalId: seleccionada?.id ?? "",
            pin,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          const msg = data?.error ?? "No se pudo entrar.";
          setError(
            msg === "PIN incorrecto para esta tienda."
              ? "PIN incorrecto para esta tienda. Si eres el admin, usa «Resetear PIN (admin)» para generar uno nuevo."
              : msg,
          );
          setPin("");
          setPinKey((k) => k + 1);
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
          body: JSON.stringify({
            empresa: seleccionada?.empresaSlug ?? "",
            setupSecret,
          }),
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
    <div className="login-card">
      <div className="login-card-accent" aria-hidden />
      <p className="login-brand-mark">POS</p>
      <h1 className="login-title">
        {seleccionada?.empresaNombre ?? "Punto de venta"}
      </h1>
      <p className="brand-credit">By: A.Marrero</p>
      <p className="login-sub muted">
        {tiendaFija
          ? "Ingresa tu PIN"
          : "Elige la tienda y escribe tu PIN. En la caja puedes fijarla con el botón de abajo."}
      </p>

      {!tiendaFija ? (
        <>
          <label className="login-field muted">
            Tienda de este punto de venta
            <select
              className="select"
              value={seleccionada?.id ?? ""}
              onChange={(e) => {
                setSucursalId(e.target.value);
                setResetResult(null);
              }}
            >
              {tiendas.map((t) => (
                <option key={t.id} value={t.id}>
                  {etiquetaTienda(t, empresaScoped)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-gold login-btn-block"
            onClick={fijarTienda}
            disabled={!seleccionada}
          >
            Fijar tienda en este equipo
          </button>
          <p className="muted login-hint">
            En la PC de caja, fija la tienda para que este equipo quede ligado a
            ese punto de venta. El PIN del cajero solo abre esa tienda.
          </p>
        </>
      ) : (
        <div className="login-tienda-badge">
          <span className="badge">
            Tienda asignada:{" "}
            {seleccionada
              ? etiquetaTienda(seleccionada, empresaScoped)
              : "—"}
          </span>
          <p className="muted login-hint-sm">Fijada en este navegador</p>
          <button
            type="button"
            className="ghost login-btn-block"
            onClick={desbloquearTienda}
          >
            Cambiar tienda
          </button>
        </div>
      )}

      <label className="login-field muted">
        PIN
        <InputPin
          key={`login-pin-${pinKey}`}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 12))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && pin.trim().length >= 3 && !pending) {
              onLogin();
            }
          }}
          placeholder="PIN"
          disabled={pending || !seleccionada}
          name={`login-pin-${pinKey}`}
        />
      </label>

      {error ? <p className="error">{error}</p> : null}

      <button
        type="button"
        className="primary login-btn-block login-btn-enter"
        onClick={onLogin}
        disabled={pending || !seleccionada || pin.trim().length < 3}
      >
        {pending ? "Entrando…" : "Entrar con PIN"}
      </button>

      <p className="muted login-hint-sm">
        <button
          type="button"
          className="linkish"
          onClick={() => {
            setShowReset((v) => !v);
            setError(null);
          }}
        >
          {showReset ? "Cancelar reset" : "Resetear PIN (admin)"}
        </button>
      </p>

      {showReset ? (
        <form onSubmit={onReset} className="login-reset">
          <p className="muted login-hint-sm">
            Para <strong>{seleccionada?.empresaNombre ?? "esta empresa"}</strong>:
            escribe tu <code>SETUP_SECRET</code> (la misma del panel admin). Se
            genera un PIN nuevo para el <strong>administrador</strong> y se
            muestra una sola vez abajo.
          </p>
          {needsSetupSecret ? (
            <label className="login-field muted">
              Clave de setup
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
            className="primary login-btn-block"
            disabled={
              pending ||
              !seleccionada ||
              (needsSetupSecret && setupSecret.trim().length < 16)
            }
          >
            {pending ? "Reseteando…" : "Generar PIN de admin"}
          </button>
        </form>
      ) : null}

      {resetResult ? (
        <div className="hints">
          <p className="flash">
            Guarda este PIN y úsalo ya en el campo de arriba (solo se muestra
            ahora):
          </p>
          <p>
            <strong>{resetResult.empresa}</strong> — {resetResult.cajero} · PIN{" "}
            <code style={{ fontSize: "1.25rem" }}>{resetResult.pin}</code>
          </p>
        </div>
      ) : null}

      {demoHints?.norte || demoHints?.sur ? (
        <div className="hints">
          <p className="muted">Solo entorno local (no se publica):</p>
          {demoHints.norte ? (
            <p>
              <strong>Abarrotes Norte · Norte Centro</strong> — Ana · PIN{" "}
              <code>{demoHints.norte}</code>
              {" · "}
              <Link href="/e/norte" className="linkish">
                /e/norte
              </Link>
            </p>
          ) : null}
          {demoHints.sur ? (
            <p>
              <strong>Mini Market Sur · Sur Plaza</strong> — Luis · PIN{" "}
              <code>{demoHints.sur}</code>
              {" · "}
              <Link href="/e/sur" className="linkish">
                /e/sur
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {portalNote ? <p className="muted login-hint-sm">{portalNote}</p> : null}

      {!empresaScoped ? (
        <p className="muted login-hint-sm">
          <Link href="/admin" className="linkish">
            Crear empresas y suscripciones
          </Link>
        </p>
      ) : null}
    </div>
  );
}
