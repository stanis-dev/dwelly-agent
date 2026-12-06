import type { KnipConfig } from "knip";

const cssImports = (text: string) => [...text.matchAll(/(?<=@)import[^;]+/g)].join("\n");

export default {
    ignore: [".claude/skills/**", ".agents/skills/**"],
    workspaces: {
        web: { ignore: ["components/ui/**"] },
    },
    compilers: { css: cssImports },
} satisfies KnipConfig;
