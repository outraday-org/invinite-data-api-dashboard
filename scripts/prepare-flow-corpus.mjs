#!/usr/bin/env node
/** Prepare the frozen real API renderer's per-statement corpus without re-rendering or recalculating any value.
 * Usage: node scripts/prepare-flow-corpus.mjs <captured.jsonl.gz> <scope-receipt.json> <base-sha> <candidate-sha> <out-dir> [segment-cases.jsonl.gz]
 * Segment sidecar lines: {id:'statement:<stored-id>',cases:{off:{rows:[],partial:false},business:{rows:[servedV2Segment,...],partial:false},product:...,geographic:...}}.
 * Each sidecar must represent the actual request's ordered first page (100 rows), including its partial marker.
 * Without a sidecar the manifest is explicitly OFF-ONLY and cannot pass the full release gate.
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

export function normalizedStatement(entry, segmentCases) {
    const basis = { as_reported: "as-reported", standardized: "standardized" }[entry.basis];

    const statement = { balance_sheet: "balance-sheet", cash_flow_statement: "cash-flow", income_statement: "income-statement" }[entry.statement];

    if (!basis || !statement || !Number.isInteger(entry.statement_id) || !entry.row) throw new Error("Unrecognized frozen API corpus coordinate");

    return {
        basis,
        id: `statement:${entry.statement_id}`,
        // Preserve the real serializer's field and fact insertion order; it can break root-selection ties.
        row: entry.row,
        ...(segmentCases ? { segmentCases } : {}),
        segments: [],
        segmentsComplete: true,
        segmentsScope: segmentCases ? "complete-request-cases" : "off-only-no-segment-request",
        statement,
    };
}

async function* lines(filePath) {
    const raw = createReadStream(filePath);

    const stream = filePath.endsWith(".gz") ? raw.pipe(createGunzip()) : raw;

    for await (const line of createInterface({ crlfDelay: Infinity, input: stream })) {
        if (!line.trim()) throw new Error("Blank captured input line");

        yield line;
    }
}

async function fileHash(filePath) {
    const hasher = createHash("sha256");

    for await (const bytes of createReadStream(filePath)) hasher.update(bytes);

    return hasher.digest("hex");
}

export async function prepare({ baseSha, candidateSha, capturePath, outDir, scopeReceiptPath, segmentCasesPath }) {
    const sidecar = new Map();

    if (segmentCasesPath) {
        for await (const line of lines(segmentCasesPath)) {
            const entry = JSON.parse(line);

            if (sidecar.has(entry.id)) throw new Error(`Duplicate segment sidecar coordinate ${entry.id}`);

            for (const choice of ["off", "business", "product", "geographic"]) {
                const selection = entry.cases?.[choice];

                if (!selection || !Array.isArray(selection.rows) || typeof selection.partial !== "boolean") throw new Error(`Incomplete segment case ${entry.id}/${choice}`);
            }

            sidecar.set(entry.id, entry.cases);
        }
    }

    const captureHash = await fileHash(capturePath);

    const scopeReceiptBytes = await readFile(scopeReceiptPath);

    const ciks = new Set();

    const seen = new Set();

    const cells = Object.fromEntries(["as-reported", "standardized"].flatMap(basis => ["annual", "quarterly", "ytd", "ttm"].map(period => [`${basis}|${period}`, 0])));

    const entries = [];

    await mkdir(outDir, { recursive: true });

    const corpusPath = resolve(outDir, "corpus.jsonl.gz");

    const output = createGzip({ level: 6 });

    const completion = pipeline(output, createWriteStream(corpusPath, { flags: "wx" }));

    completion.catch(() => undefined);

    try {
        for await (const line of lines(capturePath)) {
            const captured = JSON.parse(line);

            const id = `statement:${captured.statement_id}`;

            if (segmentCasesPath && !sidecar.has(id)) throw new Error(`Missing segment request cases ${id}`);

            const normalized = normalizedStatement(captured, sidecar.get(id));

            if (seen.has(id)) throw new Error(`Duplicate statement ${id}`);

            seen.add(id);

            ciks.add(normalized.row.company.cik);

            const cell = `${normalized.basis}|${normalized.row.period}`;

            if (!(cell in cells)) throw new Error(`Unknown period ${id}`);

            cells[cell] += 1;

            const serialized = JSON.stringify(normalized);

            entries.push({ id, sha256: hash(serialized) });

            if (!output.write(`${serialized}\n`)) await once(output, "drain");
        }

        output.end();

        await completion;

        if (segmentCasesPath && seen.size !== sidecar.size) throw new Error("Unused sidecar coordinates");

        if (captureHash !== await fileHash(capturePath)) throw new Error("Captured inputs changed during preparation");

        const manifest = {
            baseSha,
            candidateSha,
            captureHash,
            cells,
            choices: segmentCasesPath ? ["off", "business", "product", "geographic"] : ["off"],
            ciks: [...ciks].sort(),
            complete: true,
            corpusHash: await fileHash(corpusPath),
            entries,
            scopeEvidence: scopeReceiptPath,
            scopeReceiptHash: hash(scopeReceiptBytes),
            segmentCasesHash: segmentCasesPath ? await fileHash(segmentCasesPath) : null,
        };

        await writeFile(resolve(outDir, "manifest.json"), `${JSON.stringify(manifest)}\n`, { flag: "wx" });

        await writeFile(resolve(outDir, "approvals.json"), "[]\n", { flag: "wx" });

        return { cells, statements: seen.size };
    }
    finally {
        output.destroy();

        await completion.catch(() => undefined);
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [capturePath, scopeReceiptPath, baseSha, candidateSha, outDir, segmentCasesPath] = process.argv.slice(2);

    if (!outDir) throw new Error("Usage: prepare-flow-corpus.mjs <captured.jsonl.gz> <scope-receipt.json> <base-sha> <candidate-sha> <out-dir> [segment-cases.jsonl.gz]");

    console.log(JSON.stringify(await prepare({ baseSha, candidateSha, capturePath, outDir, scopeReceiptPath, segmentCasesPath })));
}
