import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trazo — tu estudio de dibujo en realidad aumentada",
  description:
    "Proyecta cualquier imagen sobre una superficie y cálcala a escala con realidad aumentada.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
