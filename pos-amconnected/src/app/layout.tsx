import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "POS amconnected",
  description: "Punto de venta multiempresa amconnected",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
