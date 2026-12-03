import type { Metadata } from "next";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "RailExpress — Next-Gen Express Railway Ticketing",
  description:
    "Cinematic 3D express railway ticketing platform for Bangladesh intercity routes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#06090c] text-[#f4f7f6] antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
