import type { KnipConfig } from "knip";

const cssImports = (text: string) => [...text.matchAll(/(?<=@)import[^;]+/g)].join("\n");

export default {
    workspaces: {
        web: { ignore: ["components/ui/**"] },
    },
    compilers: { css: cssImports },
} satisfies KnipConfig;
