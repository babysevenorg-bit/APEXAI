import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Apex by Spyro Companies",
  description:
    "Apex by Spyro Companies turns an idea into a tested application with NVIDIA NIM models on Windows, macOS, and Linux."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
