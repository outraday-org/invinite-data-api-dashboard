import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import * as z from "zod";

const packageJson = z.object({
    scripts: z.object({ build: z.string(), dev: z.string(), preview: z.string() }),
}).parse(JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")));

const envFileFlag = "--env-file-if-exists=.env";

function probeLocalEnvironment(envContents: string | undefined, inheritedKey?: string): unknown {
    const directory = mkdtempSync(join(tmpdir(), "dashboard-dev-env-"));

    const childEnvironment = { ...process.env };

    delete childEnvironment.INVINITE_DATA_API_KEY;

    if (inheritedKey !== undefined) childEnvironment.INVINITE_DATA_API_KEY = inheritedKey;

    try {
        if (envContents !== undefined) writeFileSync(join(directory, ".env"), envContents);

        return JSON.parse(execFileSync(process.execPath, [
            envFileFlag,
            "--input-type=module",
            "-e",
            "console.log(JSON.stringify({ key: process.env.INVINITE_DATA_API_KEY ?? null }))",
        ], { cwd: directory, encoding: "utf8", env: childEnvironment, stdio: ["ignore", "pipe", "pipe"] }));
    }
    finally {
        rmSync(directory, { force: true, recursive: true });
    }
}

test("only the local dev entry loads the optional server env file", () => {
    assert.match(packageJson.scripts.dev, /^node --env-file-if-exists=\.env node_modules\/vite\/bin\/vite\.js dev /);

    for (const command of [packageJson.scripts.build, packageJson.scripts.preview]) {
        assert.doesNotMatch(command, /env-file/);
    }
});

test("the optional loader replaces only Netlify's local DEV env injection, never hosted auth", () => {
    const viteConfig = readFileSync(new URL("../../../vite.config.ts", import.meta.url), "utf8");

    assert.match(viteConfig, /netlify\(\{\s*dev:\s*\{\s*environmentVariables:\s*\{\s*enabled:\s*false\s*\}\s*\}\s*\}\)/);
});

test("an absent local env file leaves the fallback absent without preventing dev startup", () => {
    assert.deepEqual(probeLocalEnvironment(undefined), { key: null });
});

test("the dev loader makes an unprefixed dummy server key available to process.env", () => {
    assert.deepEqual(probeLocalEnvironment("INVINITE_DATA_API_KEY=dummy-local-test-key\n"), { key: "dummy-local-test-key" });
});

test("an inherited server environment takes precedence over the optional local file", () => {
    assert.deepEqual(probeLocalEnvironment("INVINITE_DATA_API_KEY=dummy-local-test-key\n", "dummy-inherited-test-key"), { key: "dummy-inherited-test-key" });
});
