import type { ReactNode } from "react";
import { Geist } from "next/font/google";
import { Nav } from "@/components/nav";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata = { title: "Dwelly agent" };

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" className={`${geist.variable} font-sans antialiased`}>
            {/* The nav stays on top; each page fills and scrolls the space below it. */}
            <body className="flex h-dvh flex-col bg-background text-foreground">
                <Nav />
                <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
            </body>
        </html>
    );
}
