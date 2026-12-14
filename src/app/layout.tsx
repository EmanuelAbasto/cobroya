import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CobroYa — Confirma cada cobro QR",
  description: "Demo interactiva de CobroYa: confirmación por voz de pagos QR para tiendas de barrio.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
