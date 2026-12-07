import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "POS multi-empresas",
  description:
    "Punto de venta multi-tenant: cada empresa aislada, sin cruce de datos.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
