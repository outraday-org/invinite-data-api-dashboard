import viteReact from "@vitejs/plugin-react";
import viteTsConfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// The dashboard shows moments in the viewer's timezone, and tests assert the rendered day: they read as a New York
// viewer's on every machine.
process.env.TZ = "America/New_York";

// Kept apart from vite.config.ts so the Netlify / TanStack Start plugins never load under vitest.
// `*.test.ts` run in node; a component test (`*.test.tsx`) opts into jsdom with the pragma
// `// @vitest-environment jsdom` on its first line (vitest 4 has no environmentMatchGlobs).
export default defineConfig({
    plugins: [
        viteTsConfigPaths({
            projects: ["./tsconfig.json"],
        }),
        viteReact(),
    ],
    test: {
        environment: "node",
        include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
        setupFiles: ["src/test/setup.ts"],
    },
});
