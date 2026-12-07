"use client";

const WORD = "amconnected";

/**
 * Splash: solo el wordmark amconnected.
 * Letras entran de izquierda a derecha, chocan y se acomodan.
 */
export function LoadingAmconnected({
  label = "Conectando…",
}: {
  label?: string;
}) {
  return (
    <div
      className="amc-loading"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="amc-wordmark" aria-label="amconnected">
        {WORD.split("").map((letter, i) => (
          <span
            key={`${letter}-${i}`}
            className={`amc-letter${i < 2 ? " amc-letter-am" : " amc-letter-rest"}`}
            style={{ animationDelay: `${i * 0.09}s` }}
          >
            {letter}
          </span>
        ))}
      </div>
      <p className="amc-tagline" aria-hidden>
        CONNECTIVITY SOLUTIONS
      </p>
      <div className="amc-loading-bar" aria-hidden>
        <span />
      </div>
      <p className="amc-loading-label">{label}</p>
    </div>
  );
}
