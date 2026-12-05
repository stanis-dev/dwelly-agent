"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DwellyLogo } from "@/components/dwelly-logo";

const links = [
    { href: "/", label: "Chat" },
    { href: "/sessions", label: "Sessions" },
    { href: "/evals", label: "Evals" },
];

export function Nav() {
    const path = usePathname();
    const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

    return (
        <nav className="h-14 shrink-0 border-b text-sm">
            <div className="page-column flex h-full items-center gap-5">
                <DwellyLogo className="h-5 w-auto" />
                {links.map(link => (
                    <Link
                        key={link.href}
                        href={link.href}
                        className={isActive(link.href) ? "text-foreground" : "text-muted-foreground hover:text-foreground"}
                    >
                        {link.label}
                    </Link>
                ))}
            </div>
        </nav>
    );
}
