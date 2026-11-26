import type { ReactNode } from "react";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata = { title: "Dwelly agent" };

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" className={`${geist.variable} font-sans antialiased`}>
            <body className="bg-background text-foreground">{children}</body>
        </html>
    );
}
