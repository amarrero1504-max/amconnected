import "server-only";

/** Mensajes claros cuando las keys de Supabase del host están mal. */
export function mensajeErrorSupabase(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : error && typeof error === "object" && "message" in error
          ? String((error as { message?: unknown }).message || "")
          : "";
  const msg = raw.toLowerCase();
  if (
    msg.includes("invalid api key") ||
    msg.includes("invalid jwt") ||
    (msg.includes("jwt") && msg.includes("invalid")) ||
    (msg.includes("unauthorized") && msg.includes("key"))
  ) {
    return (
      "La clave de Supabase del servidor no es válida. En secretos de la app revisa que " +
      "SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY sean del mismo proyecto " +
      "(service_role, no la anon, en SERVICE_ROLE_KEY)."
    );
  }
  if (msg.includes("fetch failed") || msg.includes("enotfound") || msg.includes("network")) {
    return "No se pudo contactar Supabase. Revisa SUPABASE_URL en los secretos de la app.";
  }
  return raw || "Error de Supabase.";
}

export function esErrorCredencialSupabase(error: unknown): boolean {
  const msg = String(
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error
        ? (error as { message?: unknown }).message
        : error || "",
  ).toLowerCase();
  return (
    msg.includes("invalid api key") ||
    msg.includes("invalid jwt") ||
    (msg.includes("jwt") && msg.includes("invalid"))
  );
}
