import type { ReactNode } from "react";
import { Agentation } from "agentation";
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
                {/* Dev only: click any element to pin a note; the coding agent reads the notes from the
                    Agentation MCP server on :4747. */}
                {process.env.NODE_ENV === "development" && <Agentation endpoint="http://localhost:4747" />}
            </body>
        </html>
    );
}
