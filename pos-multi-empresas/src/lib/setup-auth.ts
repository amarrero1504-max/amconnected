import "server-only";

import { timingSafeEqual } from "node:crypto";

function readSetupSecret(): string {
  return process.env.SETUP_SECRET?.trim() ?? "";
}

function allowInsecureLocal(): boolean {
  return process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() === "1";
}

/** Setup siempre exige SETUP_SECRET salvo escape local explícito. */
export function setupAvailable(): { ok: true } | { ok: false; reason: string } {
  if (allowInsecureLocal()) return { ok: true };
  if (readSetupSecret().length >= 16) return { ok: true };
  return {
    ok: false,
    reason:
      "Falta SETUP_SECRET (≥16 caracteres). Sin eso no se puede preparar la prueba.",
  };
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
      "Clave de setup incorrecta. Debe ser exactamente la misma que SETUP_SECRET en Secrets de la app.",
    );
  }
}
