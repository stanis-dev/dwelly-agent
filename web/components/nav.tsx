"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DwellyLogo } from "@/components/dwelly-logo";
import { Button } from "@/components/ui/button";

const links = [
    { href: "/events", label: "Events" },
    { href: "/cases", label: "Cases" },
    { href: "/evals", label: "Evals" },
];

export function Nav() {
    const path = usePathname();

    return (
        <nav className="h-14 shrink-0 border-b">
            <div className="page-column flex h-full items-center gap-1">
                <DwellyLogo className="mr-3 h-5 w-auto" />
                {links.map(link => (
                    <Button key={link.href} asChild size="sm" variant={path.startsWith(link.href) ? "secondary" : "ghost"}>
                        <Link href={link.href}>{link.label}</Link>
                    </Button>
                ))}
            </div>
        </nav>
    );
}
