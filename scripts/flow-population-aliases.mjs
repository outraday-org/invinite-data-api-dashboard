#!/usr/bin/env node
/** Account every captured occurrence across separate coherent populations; NEVER overwrite a shared stored id.
 * Usage: node scripts/flow-population-aliases.mjs <out-dir> <label=inputs-dir> ...
 */
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip, createGzip } from "node:zlib";

import { hash } from "./flow-corpus-audit.mjs";

export async function account({ outDir, populations }) {
    const aliases = new Map();

    const scopes = [];

    let occurrences = 0;

    for (const { inputDir, label } of populations) {
        if (scopes.some(scope => scope.label === label)) throw new Error("Duplicate population label");

        const manifestBytes = await readFile(resolve(inputDir, "manifest.json"));

        const manifest = JSON.parse(manifestBytes);

        const expected = new Map(manifest.entries.map(entry => [entry.id, entry.sha256]));

        if (expected.size !== manifest.entries.length) throw new Error(`Duplicate manifest coordinates in ${label}`);

        const seen = new Set();

        const source = createReadStream(resolve(inputDir, "corpus.jsonl.gz"));

        const inputHasher = createHash("sha256");

        source.on("data", bytes => inputHasher.update(bytes));

        for await (const line of createInterface({ crlfDelay: Infinity, input: source.pipe(createGunzip()) })) {
            const row = JSON.parse(line);

            const inputHash = hash(line);

            if (seen.has(row.id) || expected.get(row.id) !== inputHash) throw new Error(`Unaccounted coordinate in ${label}`);

            seen.add(row.id);

            const occurrencesOfId = aliases.get(row.id) ?? [];

            occurrencesOfId.push({ inputHash, label });

            aliases.set(row.id, occurrencesOfId);

            occurrences += 1;
        }

        if (seen.size !== expected.size || inputHasher.digest("hex") !== manifest.corpusHash) throw new Error(`Population capture changed or truncated: ${label}`);

        scopes.push({ captureHash: manifest.captureHash, corpusHash: manifest.corpusHash, label, manifestHash: hash(manifestBytes), statements: seen.size });
    }

    await mkdir(outDir, { recursive: true });

    const output = createGzip({ level: 6 });

    const done = pipeline(output, createWriteStream(resolve(outDir, "aliases.jsonl.gz"), { flags: "wx" }));

    done.catch(() => undefined);

    let crossSnapshotIds = 0;

    let changedInputIds = 0;

    try {
        for (const [id, occurrencesOfId] of aliases) {
            if (occurrencesOfId.length > 1) crossSnapshotIds += 1;

            if (new Set(occurrencesOfId.map(row => row.inputHash)).size > 1) changedInputIds += 1;

            if (!output.write(`${JSON.stringify({ id, occurrences: occurrencesOfId })}\n`)) await once(output, "drain");
        }

        output.end();

        await done;

        const aliasHasher = createHash("sha256");

        for await (const bytes of createReadStream(resolve(outDir, "aliases.jsonl.gz"))) aliasHasher.update(bytes);

        const receipt = { aliasesHash: aliasHasher.digest("hex"), changedInputIds, crossSnapshotIds, identity: "(population capture hash, stored statement id); every occurrence independently compared", occurrences, populations: scopes, singleGlobalSnapshot: false, status: "ALL_OCCURRENCES_ACCOUNTED", uniqueStoredIds: aliases.size };

        await writeFile(resolve(outDir, "receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });

        return receipt;
    }
    finally {
        output.destroy();

        await done.catch(() => undefined);
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [outDir, ...args] = process.argv.slice(2);

    if (!outDir || args.length === 0) throw new Error("Usage: flow-population-aliases.mjs <out-dir> <label=inputs-dir> ...");

    const populations = args.map((arg) => {
        const separator = arg.indexOf("=");

        if (separator <= 0) throw new Error("Expected label=inputs-dir");

        return { inputDir: arg.slice(separator + 1), label: arg.slice(0, separator) };
    });

    console.log(JSON.stringify(await account({ outDir, populations })));
}
