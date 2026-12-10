import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CampusFind AI — Smart Campus Lost & Found",
  description:
    "AI-powered university lost and found recovery platform with Gemini visual matching, private ownership verification, and secure pickup handoff.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
