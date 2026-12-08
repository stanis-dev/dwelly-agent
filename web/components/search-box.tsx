"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";

export function SearchBox({ placeholder }: { placeholder: string }) {
    const router = useRouter();
    const path = usePathname();
    const params = useSearchParams();

    function type(text: string) {
        const next = new URLSearchParams(params);
        next.delete("page");
        if (text) {
            next.set("search", text);
        } else {
            next.delete("search");
        }
        router.replace(`${path}?${next}`);
    }

    return (
        <Input
            type="search"
            defaultValue={params.get("search") ?? ""}
            onChange={event => type(event.target.value)}
            placeholder={placeholder}
            className="w-64"
        />
    );
}
