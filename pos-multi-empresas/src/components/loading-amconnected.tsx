"use client";

import { useEffect, useRef } from "react";

const WORD = "amconnected";
/** Delays (i*90ms) + animación 620ms ≈ 1.5s; margen para el tagline. */
export const AMC_SPLASH_MS = 1700;

/**
 * Wordmark amconnected: letras chocan L→R y avisan al terminar.
 */
export function LoadingAmconnected({
  label = "Conectando…",
  onFinished,
}: {
  label?: string;
  onFinished?: () => void;
}) {
  const doneRef = useRef(onFinished);
  doneRef.current = onFinished;
  const fired = useRef(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (fired.current) return;
      fired.current = true;
      doneRef.current?.();
    }, AMC_SPLASH_MS);
    return () => window.clearTimeout(t);
  }, []);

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
