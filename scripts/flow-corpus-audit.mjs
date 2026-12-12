#!/usr/bin/env node
/**
 * Exhaustive task-8 presentation gate. No API/network/database calls.
 * Usage: node scripts/flow-corpus-audit.mjs <base-checkout> <corpus.jsonl> <manifest.json> <approvals.json> <out-dir>
 * Corpus lines: {id,basis,statement,row,segments,segmentsComplete:true}.
 * Manifest: {baseSha,candidateSha,ciks,entries:[{id,sha256}],scopeEvidence,complete:true}.
 * Each approval binds {id,choice,inputHash,beforeHash,afterHash,reason,proof,reviewer} exactly.
 * The scopeEvidence must cite independently reviewed exhaustive capture evidence; this tool cannot prove a roster
 * was captured from every retained stored rendering. A green local fixture exercise is not that evidence.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip, createGzip } from "node:zlib";

import { createServer } from "vite";

export const hash = value => createHash("sha256").update(value).digest("hex");

export function canonical(value) {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Non-finite comparison output");

    if (Object.is(value, -0)) return "-0";

    if (Array.isArray(value)) return `[${value.map(item => canonical(item)).join(",")}]`;

    if (value !== null && typeof value === "object") {
        return `{${Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
    }

    return JSON.stringify(value);
}

const digest = value => hash(canonical(value));

const approvalKey = entry => canonical([entry.id, entry.choice, entry.inputHash, entry.beforeHash, entry.afterHash]);

const emptyGraph = () => ({ links: [], nodes: [], notes: [] });

const coverageCells = () => new Map(["as-reported", "standardized"].flatMap(basis => ["annual", "quarterly", "ytd", "ttm"].map(period => [`${basis}|${period}`, 0])));

export async function loadFlowEvaluator(root) {
    const server = await createServer({
        configFile: false,
        logLevel: "error",
        resolve: { alias: { "@": resolve(root, "src") } },
        root,
        server: { hmr: false, middlewareMode: true, watch: null },
    });

    const load = name => server.ssrLoadModule(resolve(root, `src/lib/financials/flow/${name}.ts`));

    try {
        const [adapter, builder, specs, members, segments] = await Promise.all([load("from-api"), load("build-flow-graph"), load("statement-specs"), load("members"), load("segments")]);

        const view = existsSync(resolve(root, "src/lib/financials/flow/statement-view.ts")) ? await load("statement-view") : null;

        const sourceLabels = await server.ssrLoadModule(resolve(root, "src/lib/financials/statements.ts"));

        return {
            close: () => server.close(),
            modules: { adapter, builder, members, segments, sourceLabels, specs },
            perShare: existsSync(resolve(root, "src/lib/financials/flow/per-share.ts")) ? await load("per-share") : null,
            snapshot(input, choice) {
                const { basis, row, statement } = input;

                const currency = adapter.flowCurrency(row);

                const facts = adapter.flowFactsOf(row, statement, basis);

                const printed = adapter.flowMembersOf(row, statement, basis);

                const result = view
                    ? view.statementFlowView(facts, printed, basis, statement, currency)
                    : {
                            graph: members.withStatementMembers(builder.buildFlowGraph(facts, specs.flowSpecFor(basis, statement, facts), currency), printed, currency),
                            kind: "graph",
                        };

                const segmentId = segments.flowSegmentId(statement, choice);

                const periodAllowed = segmentId !== "seg_goodwill_business_segment" || row.period === "annual" || row.period === "quarterly";

                const requestActive = result.kind === "graph" && choice !== "off" && Boolean(segmentId) && periodAllowed;

                const graph = result.kind === "graph" ? result.graph : emptyGraph();

                const segmentCase = input.segmentCases?.[choice];

                const segmentRows = segmentCase?.rows ?? input.segments;

                const partial = segmentCase?.partial ?? false;

                const attachment = requestActive
                    ? segments.attachSegmentInputs(graph, segmentRows, statement, choice, row, currency, partial)
                    : { graph, status: "inactive" };

                const spec = specs.flowSpecFor(basis, statement, facts);

                return {
                    currency,
                    // Full adapted records account for labels, values, units, calculations and provenance, not counts.
                    facts: [...facts.values()],
                    graph: attachment.graph,
                    members: printed,
                    period: { fiscal_quarter: row.fiscal_quarter, fiscal_year: row.fiscal_year, period: row.period, period_end: row.period_end, period_start: row.period_start },
                    requestActive,
                    roots: [spec.root, spec.right].filter(Boolean),
                    segmentStatus: attachment.status,
                    source: row.source,
                    sourceText: sourceLabels.filingSourceText(row.source),
                    asOfSourceText: sourceLabels.filingSourceText({ ...row.source, restated: false }),
                    state: facts.size === 0
                        ? "no-statement"
                        : !view && !adapter.hasCalculation(facts)
                                ? "no-calculation"
                                : result.kind === "graph" && graph.links.length === 0 ? "nothing-to-draw" : result.kind,
                    ...(result.kind === "totals-only" ? { reason: result.reason, totals: result.totals } : {}),
                };
            },
        };
    }
    catch (error) {
        await server.close();

        throw error;
    }
}

export function exposedUnitOnlyConcepts(snapshot, concepts) {
    const memberConcepts = new Map(snapshot.members.map(member => [member.key, member.concept]));

    const locations = [
        ...snapshot.roots.map(key => ({ key, location: "root" })),
        ...(snapshot.totals ?? []).map(total => ({ key: total.key, location: "visible-total" })),
        ...snapshot.graph.nodes.filter(node => node.key).map(node => ({ key: node.key, location: node.member ? "member-node" : "graph-node" })),
    ];

    return locations.flatMap(({ key, location }) => {
        const concept = memberConcepts.get(key) ?? key;

        return concepts.has(concept) ? [{ concept, key, location }] : [];
    });
}

export function reviewChange(approval, change) {
    return approval?.id === change.id && approval.choice === change.choice
        && approval.inputHash === change.inputHash && approval.beforeHash === change.beforeHash && approval.afterHash === change.afterHash
        && typeof approval.reason === "string" && approval.reason.trim() !== ""
        && typeof approval.proof === "string" && approval.proof.trim() !== ""
        && typeof approval.reviewer === "string" && approval.reviewer.trim() !== "";
}

export function validateManifest(manifest) {
    if (manifest.complete !== true || typeof manifest.scopeEvidence !== "string" || !manifest.scopeEvidence.trim()
        || !Array.isArray(manifest.entries) || !Array.isArray(manifest.ciks) || !manifest.cells
        || !/^[a-f0-9]{64}$/u.test(manifest.corpusHash ?? "")
        || !/^[a-f0-9]{40}$/u.test(manifest.baseSha ?? "") || !/^[a-f0-9]{40}$/u.test(manifest.candidateSha ?? "")) throw new Error("Frozen exhaustive scope manifest is missing");

    const expected = new Map(manifest.entries.map(entry => [entry.id, entry.sha256]));

    if (expected.size !== manifest.entries.length || expected.size === 0) throw new Error("Manifest has duplicate/empty coordinates");

    for (const [id, sha256] of expected) {
        if (typeof id !== "string" || id.trim() === "" || !/^[a-f0-9]{64}$/u.test(sha256)) throw new Error("Invalid coordinate binding");
    }

    if (manifest.ciks.length === 0 || new Set(manifest.ciks).size !== manifest.ciks.length || manifest.ciks.some(cik => typeof cik !== "string" || !/^\d{1,10}$/u.test(cik))) throw new Error("Invalid or empty CIK roster");

    const cells = coverageCells();

    if (Object.keys(manifest.cells).length !== cells.size || [...cells.keys()].some(key => !Number.isInteger(manifest.cells[key]) || manifest.cells[key] < 0)
        || Object.values(manifest.cells).reduce((sum, count) => sum + count, 0) !== expected.size) throw new Error("Every basis/period cell needs exact frozen accounting, including explicit zeros");

    return expected;
}

export function validateInput(input) {
    if (!["as-reported", "standardized"].includes(input.basis) || !["balance-sheet", "income-statement", "cash-flow"].includes(input.statement)) throw new Error(`Invalid basis/statement ${input.id}`);

    if (!["annual", "quarterly", "ytd", "ttm"].includes(input.row?.period) || !input.row?.company?.cik || !input.row.source || !input.row.statements) throw new Error(`Incomplete period ${input.id}`);

    const block = input.row.statements[input.statement.replaceAll("-", "_")];

    if (!block?.facts || typeof block.facts !== "object" || Array.isArray(block.facts)) throw new Error(`Missing selected detailed statement block ${input.id}`);

    if (input.segmentsComplete !== true || !Array.isArray(input.segments)) throw new Error(`Segment capture not complete ${input.id}`);
}

export async function audit({ approvalsPath, baseRoot, candidateRoot, corpusPath, manifestPath, outDir, unitOraclePath }) {
    const manifestBytes = await readFile(manifestPath);

    const manifest = JSON.parse(manifestBytes);

    const approvalsBytes = await readFile(approvalsPath);

    const approvals = JSON.parse(approvalsBytes);

    const failures = [];

    const expected = validateManifest(manifest);

    const choices = manifest.choices ?? ["off", "business", "product", "geographic"];

    if (!Array.isArray(choices) || choices.length === 0 || new Set(choices).size !== choices.length || choices.some(choice => !["off", "business", "product", "geographic"].includes(choice))) throw new Error("Invalid comparison choices");

    if (choices.length !== 4) failures.push("Segment choice coverage is incomplete; off-only runs are diagnostic");

    const unitOracleBytes = unitOraclePath ? await readFile(unitOraclePath) : null;

    const unitOracle = unitOracleBytes ? JSON.parse(unitOracleBytes) : null;

    const unitConcepts = new Map();

    const unitCiks = new Set((unitOracle?.complete_ciks ?? []).map(cik => cik.replace(/^0+(?=\d)/u, "")));

    if (manifest.ciks.some(cik => !unitCiks.has(cik.replace(/^0+(?=\d)/u, "")))) failures.push("Source-unit oracle does not cover every corpus CIK");

    for (const pair of unitOracle?.pairs ?? []) {
        if (!pair.unit_only) continue;

        const cik = pair.cik.replace(/^0+(?=\d)/u, "");

        const concepts = unitConcepts.get(cik) ?? new Set();

        concepts.add(pair.concept);

        unitConcepts.set(cik, concepts);
    }

    if (!unitOraclePath) failures.push("Source-unit oracle is missing; opaque-unit limitations not measured");

    if (!Array.isArray(approvals)) throw new Error("Approvals must be an array, even when empty");

    const approvalLookup = new Map(approvals.map((approval, index) => [approvalKey(approval), { approval, index }]));

    if (approvalLookup.size !== approvals.length) throw new Error("Duplicate exact approvals");

    const candidateHead = execFileSync("git", ["-C", candidateRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

    const baseHead = execFileSync("git", ["-C", baseRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

    if (baseHead !== manifest.baseSha || candidateHead !== manifest.candidateSha) failures.push("SHA binding does not match the two checkouts");

    // A SHA alone never describes uncommitted code. Hash every loaded source file and record dirty state too.
    const dirty = root => execFileSync("git", ["-C", root, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" }).trim();

    if (dirty(baseRoot) || dirty(candidateRoot)) failures.push("Both checkouts must be clean; dirty candidates are diagnostic only");

    const codeFiles = [
        ...["from-api", "types", "build-flow-graph", "statement-specs", "members", "segments", "statement-view", "per-share", "root-eligibility", "segment-messages"].map(name => `src/lib/financials/flow/${name}.ts`),
        "src/components/financials-pages/flow.tsx",
        "src/components/financials-flow/flow-totals-only.tsx",
        "src/components/financials-flow/flow-diagram.tsx",
        "src/lib/financials/flow/layout.ts",
        "src/lib/financials/flow/export-png.ts",
        "src/lib/financials/statements.ts",
        "src/lib/format.ts",
        "src/styles.css",
        "package.json",
        "pnpm-lock.yaml",
    ];

    const sourceHashes = async root => Object.fromEntries(await Promise.all(codeFiles.filter(file => existsSync(resolve(root, file))).map(async file => [file, hash(await readFile(resolve(root, file)))])));

    const sourceBefore = { base: await sourceHashes(baseRoot), candidate: await sourceHashes(candidateRoot) };

    const base = await loadFlowEvaluator(baseRoot);

    let candidate;

    const completed = new Set();

    const ciks = new Set();

    const cells = coverageCells();

    let unchanged = 0;

    let changed = 0;

    let reviewed = 0;

    const usedApprovals = new Set();

    const classifications = new Map();

    let unitExposureCases = 0;

    const scriptHash = hash(await readFile(fileURLToPath(import.meta.url)));

    await mkdir(outDir, { recursive: true });

    // Gzip keeps the complete before/after population bounded on disk; backpressure bounds RAM.
    const resultsPath = resolve(outDir, "results.jsonl.gz");

    const output = createGzip({ level: 6 });

    const outputDone = pipeline(output, createWriteStream(resultsPath, { flags: "wx" }));

    outputDone.catch(() => undefined);

    const append = async (result) => {
        if (!output.write(`${JSON.stringify(result)}\n`)) await once(output, "drain");
    };

    const corpusHasher = createHash("sha256");

    try {
        candidate = await loadFlowEvaluator(candidateRoot);

        const raw = createReadStream(corpusPath);

        raw.on("data", bytes => corpusHasher.update(bytes));

        const inputStream = corpusPath.endsWith(".gz") ? raw.pipe(createGunzip()) : raw;

        for await (const line of createInterface({ crlfDelay: Infinity, input: inputStream })) {
            if (!line.trim()) {
                failures.push("Blank corpus line");

                continue;
            }

            const input = JSON.parse(line);

            const inputHash = hash(line);

            if (completed.has(input.id)) throw new Error(`Duplicate input coordinate ${input.id}`);

            if (expected.get(input.id) !== inputHash) throw new Error(`Unlisted or changed input coordinate ${input.id}`);

            validateInput(input);

            ciks.add(input.row.company.cik);

            const cell = `${input.basis}|${input.row.period}`;

            cells.set(cell, (cells.get(cell) ?? 0) + 1);

            for (const choice of choices) {
                const before = base.snapshot(input, choice);

                const after = candidate.snapshot(input, choice);

                const beforeHash = digest(before);

                const afterHash = digest(after);

                const change = { afterHash, beforeHash, choice, id: input.id, inputHash };

                const different = beforeHash !== afterHash;

                const matched = approvalLookup.get(approvalKey(change));

                const approvalIndex = matched && reviewChange(matched.approval, change) ? matched.index : -1;

                const approved = different && approvalIndex >= 0;

                if (different) {
                    changed += 1;

                    if (approved) {
                        reviewed += 1;

                        usedApprovals.add(approvalIndex);
                    }
                }
                else unchanged += 1;

                const classification = !different
                    ? "unchanged"
                    : after.state === "totals-only"
                        ? `${after.reason}-suppression`
                        : after.state === "no-monetary"
                            ? "per-share-only-exclusion"
                            : canonical(before.graph) === canonical(after.graph) ? "adapter-provenance-or-unit-retention" : "requires-coordinate-review";

                classifications.set(classification, (classifications.get(classification) ?? 0) + 1);

                const oracle = unitConcepts.get(input.row.company.cik.replace(/^0+(?=\d)/u, "")) ?? new Set();

                const unitExposures = { after: exposedUnitOnlyConcepts(after, oracle), before: exposedUnitOnlyConcepts(before, oracle) };

                if (unitExposures.after.length > 0 || unitExposures.before.length > 0) unitExposureCases += 1;

                await append({ ...change, after, approved, before, changed: different, classification, unitExposures, ...(approved ? { approval: approvals[approvalIndex] } : {}) });
            }

            completed.add(input.id);

            if (completed.size % 5000 === 0) console.log(`Compared ${completed.size}/${expected.size} statements`);
        }

        output.end();

        await outputDone;

        if (unitExposureCases > 0) failures.push(`${unitExposureCases} cases expose source-unit-only concepts; exact source-coordinate review required`);

        if (scriptHash !== hash(await readFile(fileURLToPath(import.meta.url)))) failures.push("Comparator changed during comparison");

        if (completed.size !== expected.size) failures.push(`Missing coordinates: ${[...expected.keys()].filter(id => !completed.has(id)).join(",")}`);

        if (canonical([...ciks].sort()) !== canonical([...manifest.ciks].sort())) failures.push("CIK roster mismatch");

        if (canonical(Object.fromEntries(cells)) !== canonical(manifest.cells)) failures.push("Basis/period membership counts do not match frozen manifest");

        if (changed !== reviewed) failures.push(`${changed - reviewed} unreviewed output changes`);

        if (usedApprovals.size !== approvals.length) failures.push("Unused or duplicate approvals (review manifest is stale)");

        const sourceAfter = { base: await sourceHashes(baseRoot), candidate: await sourceHashes(candidateRoot) };

        if (canonical(sourceBefore) !== canonical(sourceAfter)) failures.push("Source code changed during comparison");

        const corpusHash = corpusHasher.digest("hex");

        if (corpusHash !== manifest.corpusHash) failures.push("Corpus bytes do not match frozen manifest");

        if (dirty(baseRoot) || dirty(candidateRoot)) failures.push("A checkout changed or remains dirty at completion");

        const finalBaseHead = execFileSync("git", ["-C", baseRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

        const finalCandidateHead = execFileSync("git", ["-C", candidateRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

        if (finalBaseHead !== baseHead || finalCandidateHead !== candidateHead) failures.push("A checkout HEAD changed during comparison; rebase invalidates the proof");

        const receipt = {
            approvalsHash: hash(approvalsBytes),
            baseSha: manifest.baseSha,
            candidateSha: manifest.candidateSha,
            cells: Object.fromEntries(cells),
            changed,
            choices,
            classifications: Object.fromEntries(classifications),
            comparatorHash: scriptHash,
            completed: completed.size,
            completedCiks: [...ciks].sort(),
            corpusHash,
            expected: expected.size,
            expectedCiks: manifest.ciks,
            failures,
            manifestHash: hash(manifestBytes),
            reviewed,
            scopeEvidence: manifest.scopeEvidence,
            sourceHashes: sourceBefore,
            status: failures.length > 0 ? "BLOCKED" : "PASS",
            unchanged,
            unitExposureCases,
            unitOracleHash: unitOracleBytes ? hash(unitOracleBytes) : null,
        };

        const resultsHasher = createHash("sha256");

        for await (const bytes of createReadStream(resultsPath)) resultsHasher.update(bytes);

        receipt.resultsHash = resultsHasher.digest("hex");

        await writeFile(resolve(outDir, "receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });

        return receipt;
    }
    finally {
        output.destroy();

        await outputDone.catch(() => undefined);

        await base.close();

        await candidate?.close();
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [baseRoot, corpusPath, manifestPath, approvalsPath, outDir, unitOraclePath] = process.argv.slice(2).map(value => resolve(value));

    if (!outDir) throw new Error("Usage: flow-corpus-audit.mjs <base-checkout> <corpus.jsonl> <manifest.json> <approvals.json> <out-dir>");

    const candidateRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

    const receipt = await audit({ approvalsPath, baseRoot, candidateRoot, corpusPath, manifestPath, outDir, unitOraclePath });

    console.log(JSON.stringify(receipt));

    if (receipt.status !== "PASS") process.exitCode = 1;
}
