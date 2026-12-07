"use client";

/**
 * Pantalla de carga con el logotipo amconnected “armándose”.
 * Simula progreso mientras bootstrap (u otra espera) corre.
 */
export function LoadingAmconnected({
  label = "Conectando…",
}: {
  label?: string;
}) {
  return (
    <div className="amc-loading" role="status" aria-live="polite" aria-busy="true">
      <div className="amc-loading-stage">
        <div className="amc-loading-glow" aria-hidden />
        <div className="amc-loading-reveal">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="amc-loading-logo"
            src="/amconnected-logo.png"
            alt="amconnected"
            width={420}
            height={180}
            decoding="async"
            onError={(e) => {
              // Si el PNG no carga, no dejar la pantalla en blanco.
              e.currentTarget.style.display = "none";
            }}
          />
        </div>
        <div className="amc-loading-scan" aria-hidden />
        <div className="amc-loading-nodes" aria-hidden>
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="amc-loading-bar" aria-hidden>
        <span />
      </div>
      <p className="amc-loading-label">{label}</p>
    </div>
  );
}
