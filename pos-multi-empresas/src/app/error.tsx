"use client";

export default function Error({ reset }: { reset: () => void }) {
  return (
    <main className="shell">
      <div className="login-form">
        <p className="muted">Cargando de nuevo…</p>
        <button type="button" className="primary" onClick={() => reset()}>
          Reintentar
        </button>
      </div>
    </main>
  );
}
