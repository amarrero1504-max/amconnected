import "server-only";

import { timingSafeEqual } from "node:crypto";

function readSetupSecret(): string {
  return process.env.SETUP_SECRET?.trim() ?? "";
}

function allowInsecureLocal(): boolean {
  return process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() === "1";
}

/** Panel /admin y altas de empresa: SETUP_SECRET (≥16) salvo escape local. */
export function setupAvailable(): { ok: true } | { ok: false; reason: string } {
  if (allowInsecureLocal()) return { ok: true };
  if (readSetupSecret().length >= 16) return { ok: true };
  return {
    ok: false,
    reason:
      "Falta SETUP_SECRET (≥16 caracteres). Sin eso no se puede administrar empresas.",
  };
}

export function needsSetupSecret(): boolean {
  return process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() !== "1";
}

export async function assertSetupAuthorized(provided: string): Promise<void> {
  const availability = setupAvailable();
  if (!availability.ok) {
    throw new Error(availability.reason);
  }

  if (allowInsecureLocal()) {
    return;
  }

  const expected = readSetupSecret();
  const got = provided.trim();
  if (got.length < 16) {
    throw new Error("La clave de setup debe tener al menos 16 caracteres.");
  }
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error(
      "Clave de setup incorrecta. Debe coincidir con SETUP_SECRET.",
    );
  }
}
