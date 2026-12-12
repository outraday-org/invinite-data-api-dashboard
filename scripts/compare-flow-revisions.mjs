#!/usr/bin/env node
/** Strict old-candidate -> fixed-candidate accounting: do not approve any loss/change of a previously reported graph.
 * Usage: node scripts/compare-flow-revisions.mjs <old-results.gz> <fixed-results.gz> <out.json>
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";

import { canonical } from "./flow-corpus-audit.mjs";

async function* records(file) {
    for await (const line of createInterface({ crlfDelay: Infinity, input: createReadStream(file).pipe(createGunzip()) })) yield JSON.parse(line);
}

async function digest(file) {
    const hasher = createHash("sha256");

    for await (const bytes of createReadStream(file)) hasher.update(bytes);

    return hasher.digest("hex");
}

export async function compare({ fixedPath, oldPath, outPath }) {
    const fixed = records(fixedPath)[Symbol.asyncIterator]();

    const restored = [];

    const countOnlyEmptyStates = [];

    const failures = [];

    let completed = 0;

    let alreadyReported = 0;

    let identical = 0;

    for await (const prior of records(oldPath)) {
        const next = await fixed.next();

        if (next.done) throw new Error("Truncated fixed comparison");

        const current = next.value;

        if (prior.id !== current.id || prior.choice !== current.choice || prior.inputHash !== current.inputHash || prior.beforeHash !== current.beforeHash) throw new Error("Unpaired original/fixed coordinates");

        completed += 1;

        const equal = canonical(prior.after) === canonical(current.after);

        if (prior.after.state === "graph") {
            alreadyReported += 1;

            if (!equal) failures.push({ id: current.id, reason: "Previously reported candidate graph changed or disappeared" });
        }

        if (equal) identical += 1;
        else if (prior.after.state === "totals-only" && current.after.state === "graph") restored.push({ fixedAfterHash: current.afterHash, id: current.id, inputHash: current.inputHash, oldAfterHash: prior.afterHash, reason: "Undrawn derived witness no longer suppresses original renderer-selected reported graph; full fixed original-stage policy proof required" });
        else if (prior.after.state === "no-calculation" && current.after.state === "no-monetary"
            && prior.after.graph.nodes.length === 0 && current.after.graph.nodes.length === 0
            && current.after.facts.length > 0 && current.after.facts.every(fact => /^(?:xbrli[:_])?shares$/iu.test(fact.unit ?? ""))
            && canonical(prior.after.facts) === canonical(current.after.facts)) {
            countOnlyEmptyStates.push({ fixedAfterHash: current.afterHash, id: current.id, inputHash: current.inputHash, oldAfterHash: prior.afterHash, facts: current.after.facts, reason: "Only explicit shares-unit records, zero prior/new graph nodes, identical source values; corrected empty-state category is no monetary flow, not missing relationships" });
        }
        else failures.push({ fixedState: current.after.state, id: current.id, oldState: prior.after.state, reason: "Unexpected revision output difference" });
    }

    if (!(await fixed.next()).done) throw new Error("Unaccounted extra fixed outputs");

    const receipt = { alreadyReportedPreserved: alreadyReported, completed, countOnlyEmptyStates, failures, fixedResultsHash: await digest(fixedPath), identicalOutputs: identical, oldResultsHash: await digest(oldPath), restored, restoredCount: restored.length, status: failures.length > 0 ? "BLOCKED" : "ALL_REPORTED_GRAPHS_PRESERVED_FALSE_SUPPRESSIONS_RESTORED" };

    await writeFile(outPath, `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });

    return receipt;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [oldPath, fixedPath, outPath] = process.argv.slice(2);

    if (!outPath) throw new Error("Usage: compare-flow-revisions.mjs <old-results.gz> <fixed-results.gz> <out.json>");

    const receipt = await compare({ fixedPath, oldPath, outPath });

    console.log(JSON.stringify({ completed: receipt.completed, failures: receipt.failures, restoredCount: receipt.restoredCount, status: receipt.status }));

    if (receipt.failures.length > 0) process.exitCode = 1;
}
