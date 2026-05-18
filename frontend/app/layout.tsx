import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "NotifDrive",
  description: "Sistema de notificaciones masivas",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
