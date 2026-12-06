"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function SearchBox({ placeholder }: { placeholder: string }) {
    const router = useRouter();
    const path = usePathname();
    const params = useSearchParams();

    function type(text: string) {
        const next = new URLSearchParams(params);
        if (text) {
            next.set("search", text);
        } else {
            next.delete("search");
        }
        router.replace(`${path}?${next}`);
    }

    return (
        <input
            type="search"
            defaultValue={params.get("search") ?? ""}
            onChange={event => type(event.target.value)}
            placeholder={placeholder}
            className="h-7 w-64 rounded-md border bg-transparent px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
        />
    );
}
