import type { ReactNode } from "react";
import { Agentation } from "agentation";
import { cn } from "cn";
import { Geist } from "next/font/google";
import { Nav } from "@/components/nav";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata = { title: "Dwelly agent" };

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" className={cn(geist.variable, "font-sans antialiased")}>
            <body className="flex h-dvh flex-col bg-background text-foreground">
                <TooltipProvider>
                    <Nav />
                    <div className="relative min-h-0 flex-1 overflow-y-auto">{children}</div>
                </TooltipProvider>
                {process.env.NODE_ENV === "development" && <Agentation endpoint="http://localhost:4747" />}
            </body>
        </html>
    );
}
