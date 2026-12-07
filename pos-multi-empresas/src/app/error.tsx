"use client";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="shell">
      <div className="login-form">
        <p className="error">Algo falló al cargar.</p>
        <button type="button" className="primary" onClick={() => reset()}>
          Reintentar
        </button>
      </div>
    </main>
  );
}
