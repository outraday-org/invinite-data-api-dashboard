#!/usr/bin/env node
/**
 * Check EVERY captured candidate output against the narrowly authorized presentation policy, using the ORIGINAL
 * baseline root/builder/member/segment functions. This is not a financial calculator and does not approve itself.
 * Emits exact-coordinate proposed approvals WITHOUT reviewer identity. Independent review is still mandatory.
 * Usage: node scripts/review-flow-changes.mjs <base-root> <candidate-root> <corpus.gz> <results.gz> <out-dir> <choices comma-list>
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

import { canonical, hash, loadFlowEvaluator } from "./flow-corpus-audit.mjs";

const equal = (left, right) => canonical(left) === canonical(right);

const withoutMetadata = ({ quality: _quality, unit: _unit, ...financial }) => financial;

const QUALITIES = new Set(["calculated", "estimated", "reported"]);

const parseQuality = value => (value === null ? null : typeof value === "string" && QUALITIES.has(value) ? value : undefined);

const metadata = (raw) => {
    const quality = parseQuality(raw?.quality);

    return {
        ...(quality !== undefined ? { quality } : {}),
        ...(typeof raw?.unit === "string" ? { unit: raw.unit } : {}),
    };
};

// Independent reference from backend catalog rows whose declared unit is shares, not candidate root policy.
const COUNT_ROOT_KEYS = new Set([
    "bs_common_stock_shares_issued", "bs_common_stock_shares_outstanding",
    "is_basic_weighted_average_shares_outstanding", "is_diluted_weighted_average_shares_outstanding",
    "CommonStockSharesIssued", "CommonStockSharesOutstanding", "EntityCommonStockSharesOutstanding",
    "WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted", "WeightedAverageNumberOfSharesOutstandingBasic",
]);

const eligibleRoot = fact => !COUNT_ROOT_KEYS.has(fact.key)
    && !COUNT_ROOT_KEYS.has(fact.key.split(":").at(-1)?.split("_").at(-1))
    && !/^(?:xbrli[:_])?shares$/iu.test(fact.unit?.trim() ?? "");

/** Separate reconstruction from the approved rules; never calls candidate statementFlowView or member selection. */
export function expectedPresentation(input, choice, original, isPerShare) {
    const { adapter, builder, members, segments, specs } = original;

    const currency = adapter.flowCurrency(input.row);

    const raw = input.row.statements[input.statement.replaceAll("-", "_")];

    const originalFacts = adapter.flowFactsOf(input.row, input.statement, input.basis);

    const facts = new Map([...originalFacts].map(([key, fact]) => [key, { ...fact, ...metadata(raw.facts[key]) }]).filter(([key, fact]) => !isPerShare(key, fact.unit)));

    const originalMembers = adapter.flowMembersOf(input.row, input.statement, input.basis);

    const printed = originalMembers.map(member => ({ ...member, ...metadata(raw.member_facts?.find(candidate => candidate.key === member.key)) })).filter(member => !isPerShare(member.concept, member.unit));

    const rootFacts = new Map([...facts].filter(([, fact]) => eligibleRoot(fact)));

    const spec = specs.flowSpecFor(input.basis, input.statement, rootFacts);

    const roots = [spec.root, spec.right].filter(Boolean);

    const empty = { links: [], nodes: [], notes: [] };

    if (rootFacts.size === 0) return { graph: empty, requestActive: false, roots, segmentStatus: "inactive", state: originalFacts.size === 0 ? "no-statement" : "no-monetary", witness: [] };

    if (!adapter.hasCalculation(facts)) return { graph: empty, requestActive: false, roots, segmentStatus: "inactive", state: "no-calculation", witness: [] };

    const graph = builder.buildFlowGraph(facts, spec, currency);

    // The old enrichment's actual selected nodes establish the printed selection independently of the new helper.
    const enriched = members.withStatementMembers(graph, printed, currency);

    const selectedPrinted = new Set(enriched.nodes.filter(node => members.isStatementMember(node)).map(node => node.key));

    // Use ORIGINAL renderer output, not a second provenance/tree walker. Zero/scaled/depth-pruned descendants
    // have no selected node and therefore cannot turn a correct reported graph into totals-only.
    const selected = new Set(graph.nodes.flatMap(node => node.key && facts.has(node.key) ? [node.key] : []));

    const realRootKeys = roots.flatMap(key => facts.has(key) ? [key] : spec.extraFacts?.find(extra => extra.key === key)?.calculation?.map(part => part.key) ?? []);

    for (const key of realRootKeys) selected.add(key);

    const witness = [
        ...[...selected].filter(key => facts.has(key)).map(key => ({ key, kind: "consolidated", quality: facts.get(key).quality ?? "unknown" })),
        ...printed.filter(member => selectedPrinted.has(member.key)).map(member => ({ key: member.key, kind: "printed", quality: member.quality ?? "unknown" })),
    ];

    const reason = witness.some(fact => fact.quality === "estimated")
        ? "estimated"
        : witness.some(fact => fact.quality === "calculated")
            ? "calculated"
            : witness.some(fact => fact.quality !== "reported")
                ? "unknown"
                : undefined;

    if (input.basis === "as-reported" && reason) {
        const totalKeys = roots.flatMap(key => facts.has(key) ? [key] : spec.extraFacts?.find(extra => extra.key === key)?.calculation?.map(part => part.key) ?? []);

        return { graph: empty, reason, requestActive: false, roots, segmentStatus: "inactive", state: "totals-only", totals: [...new Set(totalKeys)].flatMap(key => facts.get(key) ?? []), witness };
    }

    const segmentId = segments.flowSegmentId(input.statement, choice);

    const allowed = segmentId !== "seg_goodwill_business_segment" || input.row.period === "annual" || input.row.period === "quarterly";

    const requestActive = choice !== "off" && Boolean(segmentId) && allowed;

    const selection = input.segmentCases?.[choice];

    const attachment = requestActive ? segments.attachSegmentInputs(enriched, selection?.rows ?? input.segments, input.statement, choice, input.row, currency, selection?.partial ?? false) : { graph: enriched, status: "inactive" };

    return { graph: attachment.graph, requestActive, roots, segmentStatus: attachment.status, state: enriched.links.length === 0 ? "nothing-to-draw" : "graph", witness };
}

export function verifySnapshot(input, before, after, expected) {
    const failures = [];

    // Every value, sign, label, calculation term/order and member dimension/key remains exactly equal.
    if (!equal(before.facts.map(withoutMetadata), after.facts.map(withoutMetadata))) failures.push("adapter financial records changed");

    if (!equal(before.members.map(withoutMetadata), after.members.map(withoutMetadata))) failures.push("adapter member financial records changed");

    for (const field of ["currency", "period", "source", "sourceText", "asOfSourceText"]) {
        if (!equal(before[field], after[field])) failures.push(`protected ${field} changed`);
    }

    const raw = input.row.statements[input.statement.replaceAll("-", "_")];

    for (const fact of after.facts) {
        if (!equal(metadata(fact), metadata(raw.facts[fact.key]))) failures.push(`provenance/unit not source-backed: ${fact.key}`);
    }

    for (const member of after.members) {
        const source = raw.member_facts?.find(candidate => candidate.key === member.key);

        if (!equal(metadata(member), metadata(source))) failures.push(`member provenance not source-backed: ${member.key}`);
    }

    for (const field of ["graph", "roots", "state", "requestActive", "segmentStatus", "reason", "totals"]) {
        if (!equal(after[field], expected[field])) failures.push(`unexpected presentation ${field}`);
    }

    return failures;
}

async function* lines(filePath) {
    const raw = createReadStream(filePath);

    const input = filePath.endsWith(".gz") ? raw.pipe(createGunzip()) : raw;

    for await (const line of createInterface({ crlfDelay: Infinity, input })) {
        if (!line.trim()) throw new Error("Blank proof input");

        yield line;
    }
}

async function fileHash(filePath) {
    const hasher = createHash("sha256");

    for await (const bytes of createReadStream(filePath)) hasher.update(bytes);

    return hasher.digest("hex");
}

export async function review({ baseRoot, candidateRoot, choices, corpusPath, outDir, resultsPath }) {
    const base = await loadFlowEvaluator(baseRoot);

    const candidate = await loadFlowEvaluator(candidateRoot);

    const records = lines(resultsPath)[Symbol.asyncIterator]();

    const inputHash = await fileHash(corpusPath);

    const resultHash = await fileHash(resultsPath);

    const seen = new Set();

    let compared = 0;

    let matching = 0;

    let proposed = 0;

    const errors = [];

    const boundaries = ["src/lib/financials/flow/layout.ts", "src/lib/financials/flow/export-png.ts", "src/components/financials-flow/flow-diagram.tsx", "src/lib/format.ts", "src/lib/financials/statements.ts", "src/styles.css"];

    const boundaryHashes = {};

    for (const file of boundaries) {
        const before = hash(await readFile(resolve(baseRoot, file)));

        const after = hash(await readFile(resolve(candidateRoot, file)));

        boundaryHashes[file] = { after, before };

        if (before !== after) errors.push({ error: "Reported renderer/format/color/layout boundary changed", file });
    }

    await mkdir(outDir, { recursive: true });

    const proofsPath = resolve(outDir, "policy-proofs.jsonl.gz");

    const output = createGzip({ level: 6 });

    const completion = pipeline(output, createWriteStream(proofsPath, { flags: "wx" }));

    completion.catch(() => undefined);

    try {
        for await (const line of lines(corpusPath)) {
            const input = JSON.parse(line);

            if (seen.has(input.id)) throw new Error(`Duplicate review input ${input.id}`);

            seen.add(input.id);

            for (const choice of choices) {
                const next = await records.next();

                if (next.done) throw new Error(`Truncated results at ${input.id}/${choice}`);

                const record = JSON.parse(next.value);

                if (record.id !== input.id || record.choice !== choice || record.inputHash !== hash(line)) throw new Error("Proof input/result coordinate binding mismatch");

                if (record.beforeHash !== hash(canonical(record.before)) || record.afterHash !== hash(canonical(record.after))) throw new Error(`Output hash mismatch ${input.id}/${choice}`);

                const expected = expectedPresentation(input, choice, base.modules, candidate.perShare.isPerShare);

                const failures = verifySnapshot(input, record.before, record.after, expected);

                compared += 1;

                if (failures.length === 0) matching += 1;
                else errors.push({ choice, failures, id: input.id });

                let proposal = null;

                if (failures.length === 0 && record.changed) proposal = {
                    afterHash: record.afterHash,
                    beforeHash: record.beforeHash,
                    choice,
                    id: input.id,
                    inputHash: record.inputHash,
                    proof: `${proofsPath}#${input.id}/${choice}`,
                    reason: expected.state === "totals-only" ? `${expected.reason} participating facts; exact source-backed root totals; every part link/request suppressed` : "Exact original graph composition after identified per-share exclusion; original financial values/labels/signs/relationships/source preserved; only source-backed adapter metadata added",
                    // No reviewer identity: these are proposals, not self-approved release exceptions.
                };

                if (proposal) proposed += 1;

                if (!output.write(`${JSON.stringify({ choice, expected: { graphHash: hash(canonical(expected.graph)), state: expected.state, witness: expected.witness }, failures, id: input.id, proposal })}\n`)) await once(output, "drain");
            }

            if (seen.size % 5000 === 0) console.log(`Policy checked ${seen.size} statements`);
        }

        if (!(await records.next()).done) throw new Error("Unaccounted extra results");

        output.end();

        await completion;

        if (inputHash !== await fileHash(corpusPath) || resultHash !== await fileHash(resultsPath)) throw new Error("Proof inputs changed during review");

        const receipt = { boundaryHashes, choices, compared, corpusHash: inputHash, errors, matching, proposed, proofsHash: await fileHash(proofsPath), resultsHash: resultHash, statements: seen.size, status: errors.length > 0 ? "BLOCKED" : "POLICY_MATCH_NOT_INDEPENDENTLY_APPROVED" };

        await writeFile(resolve(outDir, "policy-receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });

        return receipt;
    }
    finally {
        output.destroy();

        await completion.catch(() => undefined);

        await base.close();

        await candidate.close();

        await records.return?.();
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [baseRoot, candidateRoot, corpusPath, resultsPath, outDir, choices = "off,business,product,geographic"] = process.argv.slice(2);

    if (!outDir) throw new Error("Usage: review-flow-changes.mjs <base-root> <candidate-root> <corpus.gz> <results.gz> <out-dir> <choices comma-list>");

    const receipt = await review({ baseRoot, candidateRoot, choices: choices.split(","), corpusPath, outDir, resultsPath });

    console.log(JSON.stringify(receipt));

    if (receipt.errors.length > 0) process.exitCode = 1;
}
