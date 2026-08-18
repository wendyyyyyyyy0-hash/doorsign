import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DoorSign Thermal Dashboard",
  description: "Dual ESP32-C3 doorway thermal disturbance research dashboard",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
