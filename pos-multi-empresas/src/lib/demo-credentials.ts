import "server-only";

/** Credenciales fijas de la carga de prueba (mismas que scripts/seed-demo.mjs). */
export const DEMO_CREDENTIALS = {
  norte: { slug: "norte", nombre: "Abarrotes Norte", cajero: "Ana", pin: "482913" },
  sur: { slug: "sur", nombre: "Mini Market Sur", cajero: "Luis", pin: "739104" },
} as const;
