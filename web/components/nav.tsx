"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
    { href: "/", label: "Chat" },
    { href: "/runs", label: "Runs" },
    { href: "/evals", label: "Evals" },
];

export function Nav() {
    const path = usePathname();
    const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

    return (
        <nav className="flex items-center gap-4 border-b px-4 py-2 text-sm">
            <span className="font-medium">Dwelly agent</span>
            {links.map(link => (
                <Link
                    key={link.href}
                    href={link.href}
                    className={isActive(link.href) ? "text-foreground" : "text-muted-foreground hover:text-foreground"}
                >
                    {link.label}
                </Link>
            ))}
        </nav>
    );
}
