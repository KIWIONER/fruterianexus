import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Frutería Nexus | Fruta y Verdura Fresca de Temporada Online",
  description:
    "Compra fruta y verdura fresca de temporada, cajas semanales y packs de recetas con entrega rápida y pago seguro.",
  metadataBase: new URL("https://fruterianexus.agencialquimia.com"),
  openGraph: {
    title: "Frutería Nexus | Fruta y Verdura Fresca de Temporada",
    description:
      "Del campo a tu mesa en menos de 24h. Catálogo fresco, packs semanales y pedido rápido online.",
    type: "website",
    locale: "es_ES",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen font-sans antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
