#!/usr/bin/env node
/** Offline FU3685 proof over EACH captured occurrence, not a simultaneous database snapshot.
 * Usage: node --max-old-space-size=4096 scripts/verify-flow-display.mjs BASE_ROOT CORPUS_DIR NEW_OUT_DIR
 * Never updates baselines or old evidence. Segment OFF only. Throws on any unapproved difference.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip, createGzip } from "node:zlib";

import { createServer } from "vite";

import { canonical, hash, loadFlowEvaluator } from "./flow-corpus-audit.mjs";

const candidateRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const POPULATIONS = [
    { label: "current", expected: 56305 },
    { label: "history", expected: 95413 },
    { label: "stable-history", expected: 91052 },
];
const digest = value => hash(canonical(value));
const equal = (left, right, message) => assert.equal(canonical(left), canonical(right), message);

/** All layout fields, including future fields, retained; only node.value is excluded.
 * D3's circular object references are replaced by stable ids/indices, not omitted.
 */
export function geometryOf(layout) {
    if (layout === null) return null;
    const nodes = new Map(layout.nodes.map(node => [node, node.id]));
    const links = new Map(layout.links.map((link, index) => [link, index]));
    // Returned links are shallow clones; node link arrays still reference D3's original links.
    for (const node of layout.nodes) {
        for (const link of [...node.sourceLinks ?? [], ...node.targetLinks ?? []]) links.set(link, link.index);
    }
    function nested(value) {
        if (nodes.has(value)) return { nodeRef: nodes.get(value) };
        if (links.has(value)) return { linkRef: links.get(value) };
        if (Array.isArray(value)) return value.map(nested);
        if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, nested(item)]));
        return value;
    }
    const fields = (value, omitValue) => Object.fromEntries(Object.entries(value).filter(([key]) => !omitValue || key !== "value").map(([key, item]) => [key, nested(item)]));
    return {
        ...Object.fromEntries(Object.entries(layout).filter(([key]) => key !== "nodes" && key !== "links").map(([key, value]) => [key, nested(value)])),
        links: layout.links.map(link => fields(link, false)),
        // Include original D3 link objects too, so no field hidden behind a circular reference escapes the proof.
        originalLinks: [...links].filter(([link]) => !layout.links.includes(link)).sort((a, b) => a[1] - b[1]).map(([link]) => fields(link, false)),
        nodes: layout.nodes.map(node => fields(node, true)),
    };
}

/** Oracle comes ONLY from the delivered pre-D3 graph, never a candidate classifier. */
export function verifyValues(graph, before, after) {
    if (before === null || after === null) {
        assert.equal(before, after, "Layout eligibility changed");
        return { changed: [], correct: 0 };
    }
    const original = new Map(graph.nodes.map(node => [node.id, node.value]));
    assert.equal(original.size, graph.nodes.length, "Duplicate original node ids");
    assert.equal(after.nodes.length, original.size, "Node roster changed");
    const changed = [];
    let correct = 0;
    for (const [index, node] of after.nodes.entries()) {
        assert.ok(original.has(node.id), `Unknown candidate node ${node.id}`);
        assert.ok(Object.is(node.value, original.get(node.id)), `Candidate display differs from original graph: ${node.id}`);
        assert.equal(node.id, before.nodes[index].id);
        if (Object.is(before.nodes[index].value, node.value)) correct += 1;
        else changed.push({ id: node.id, before: before.nodes[index].value, after: node.value });
    }
    return { changed, correct };
}

async function hashFile(path) {
    const hasher = createHash("sha256");
    for await (const bytes of createReadStream(path)) hasher.update(bytes);
    return hasher.digest("hex");
}

async function sourcePin(root) {
    const paths = [];
    async function walk(directory) {
        for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
            const path = `${directory}/${entry.name}`;
            if (entry.isDirectory()) await walk(path);
            else if (!path.includes(".test.")) paths.push(path);
        }
    }
    await walk("src/lib/financials/flow");
    paths.push("src/lib/financials/statements.ts", "src/lib/financials/metric-labels.ts", "src/lib/format.ts", "src/lib/utils.ts", "src/lib/api/v2.ts", "src/lib/screen/screen-field-names.ts", "src/lib/screen/reference/screen-field-names.json", "src/components/financials-flow/flow-diagram.tsx", "package.json", "pnpm-lock.yaml");
    const files = {};
    for (const path of paths.sort()) files[path] = await hashFile(resolve(root, path));
    return { files, sha256: digest(files) };
}

async function loadLayout(root) {
    const server = await createServer({ configFile: false, logLevel: "error", resolve: { alias: { "@": resolve(root, "src") } }, root, server: { hmr: false, middlewareMode: true, watch: null } });
    try {
        const layout = await server.ssrLoadModule(resolve(root, "src/lib/financials/flow/layout.ts"));
        const format = await server.ssrLoadModule(resolve(candidateRoot, "src/lib/financials/flow/format.ts"));
        const money = await server.ssrLoadModule(resolve(root, "src/lib/format.ts"));
        return { ...layout, format, money, close: () => server.close() };
    }
    catch (error) {
        await server.close();
        throw error;
    }
}

export async function verify({ baseRoot, corpusDir, outDir }) {
    const started = Date.now();
    // Exclusive directory creation prevents accidental replacement of any retained receipt.
    await mkdir(outDir);
    const manifestBytes = await readFile(resolve(corpusDir, "retention-manifest-final.json"));
    const manifest = JSON.parse(manifestBytes);
    const scriptHash = await hashFile(fileURLToPath(import.meta.url));
    const pins = { baseline: await sourcePin(baseRoot), candidate: await sourcePin(candidateRoot) };
    const [base, candidate, baseLayout, candidateLayout] = await Promise.all([loadFlowEvaluator(baseRoot), loadFlowEvaluator(candidateRoot), loadLayout(baseRoot), loadLayout(candidateRoot)]);
    const output = createGzip({ level: 6 });
    const outputPath = resolve(outDir, "occurrences.jsonl.gz");
    const done = pipeline(output, createWriteStream(outputPath, { flags: "wx" }));
    done.catch(() => undefined);
    const aliases = new Map();
    const populations = [];
    const total = { occurrences: 0, layouts1000: 0, drawable1000: 0, nullLayouts1000: 0, extraLayouts: 0, nodes: 0, changedNodes: 0, correctNodes: 0, changedOccurrences: 0, formattingOnlyOccurrences: 0, rawFactNodes: 0, memberNodes: 0, syntheticNodes: 0, formattingChecks: 0 };
    const formatCache = new Map();
    const FORMAT_CACHE_LIMIT = 50000;
    function formatted(owner, style, value, currency) {
        const key = canonical([owner === baseLayout ? "base" : "candidate", style, value, currency]);
        if (formatCache.has(key)) return formatCache.get(key);
        const result = style === "exact"
            ? owner.format.formatFlowAmount(value, currency)
            : style === "compact"
                ? owner.money.formatMoneyCompact(value, currency)
                : owner.money.formatMoney(value, { currency, maximumFractionDigits: 0 });
        if (formatCache.size >= FORMAT_CACHE_LIMIT) formatCache.clear();
        formatCache.set(key, result);
        return result;
    }
    try {
        for (const population of POPULATIONS) {
            const filename = `${population.label}-detailed-statements.jsonl.gz`;
            const source = createReadStream(resolve(corpusDir, filename));
            const hasher = createHash("sha256");
            source.on("data", bytes => hasher.update(bytes));
            const seen = new Set();
            const cells = {};
            const ciks = new Set();
            const occurrenceHasher = createHash("sha256");
            let records = 0;
            for await (const line of createInterface({ crlfDelay: Infinity, input: source.pipe(createGunzip()) })) {
                if (process.memoryUsage().rss > 5_000_000_000) throw new Error("Proof process exceeded 5 GB budget");
                const capture = JSON.parse(line);
                const coordinate = canonical([capture.cik, capture.statement_id, capture.basis, capture.period_type, capture.statement]);
                assert.ok(!seen.has(coordinate), `Duplicate occurrence in ${population.label}`);
                seen.add(coordinate);
                ciks.add(capture.cik);
                const statement = { balance_sheet: "balance-sheet", cash_flow_statement: "cash-flow", income_statement: "income-statement" }[capture.statement];
                assert.ok(statement, `Unknown captured statement ${capture.statement}`);
                const input = { ...capture, basis: capture.basis.replaceAll("_", "-"), statement, segments: [] };
                const inputHash = hash(line);
                const originalRowHash = digest(capture.row);
                const before = base.snapshot(input, "off");
                const after = candidate.snapshot(input, "off");
                const beforeCanonical = canonical(before);
                assert.equal(beforeCanonical, canonical(after), `Full OFF snapshot changed: ${population.label} ${coordinate}`);
                const graphHash = hash(beforeCanonical);
                assert.equal(originalRowHash, digest(capture.row), "Source facts/provenance mutated by graph adaptation");
                // Check the graph's financial source values independently against frozen raw facts.
                const facts = capture.row.statements[input.statement.replaceAll("-", "_")]?.facts ?? {};
                const members = new Map(before.members.map(member => [member.key, member]));
                const deliveredSpec = base.modules.specs.flowSpecFor(input.basis, input.statement, new Map(before.facts.map(fact => [fact.key, fact])));
                for (const node of before.graph.nodes) {
                    if (node.key && Object.hasOwn(facts, node.key)) {
                        assert.ok(Object.is(node.value, facts[node.key].value), `Original graph/source mismatch ${coordinate} ${node.id}`);
                        total.rawFactNodes += 1;
                    }
                    else if (node.key && members.has(node.key)) {
                        assert.ok(Object.is(node.value, members.get(node.key).value), `Original member mismatch ${coordinate} ${node.id}`);
                        total.memberNodes += 1;
                    }
                    else {
                        if (node.key) {
                            const extra = deliveredSpec.extraFacts?.find(fact => fact.key === node.key);
                            assert.ok(extra, `Unverified keyed node ${coordinate} ${node.id}`);
                            const terms = extra.calculation ?? deliveredSpec.bridges[node.key]?.terms;
                            assert.ok(terms?.length, `Synthetic root has no delivered source formula ${coordinate} ${node.id}`);
                            const expected = terms.reduce((sum, term) => sum + term.weight * (facts[term.key]?.value ?? 0), 0);
                            assert.ok(Object.is(node.value, expected), `Synthetic root source sum changed ${coordinate} ${node.id}`);
                        }
                        total.syntheticNodes += 1;
                    }
                }
                const layouts = [];
                const widths = [1000];
                const beforeHeight = baseLayout.flowHeight(before.graph);
                const afterHeight = candidateLayout.flowHeight(after.graph);
                let displayChanged = false;
                for (const width of widths) {
                    const left = baseLayout.layoutFlow(before.graph, width, beforeHeight, input.statement);
                    const right = candidateLayout.layoutFlow(after.graph, width, afterHeight, input.statement);
                    const values = verifyValues(before.graph, left, right);
                    const geometryCanonical = canonical(geometryOf(left));
                    assert.equal(geometryCanonical, canonical(geometryOf(right)), `Geometry changed: ${population.label} ${coordinate} width=${width}`);
                    const display = (placed, owner, corrected) => placed === null
                        ? null
                        : {
                                nodes: placed.nodes.map(node => ({
                                    id: node.id,
                                    value: node.value,
                                    exact: formatted(owner, corrected ? "exact" : "delivered", node.value, before.currency),
                                    compact: formatted(owner, "compact", node.kind === "residual" || node.kind === "gross" ? Math.abs(node.value) : node.value, before.currency),
                                })),
                                links: placed.links.map(link => ({ index: link.index, value: link.value, exact: formatted(owner, corrected ? "exact" : "delivered", link.value, before.currency) })),
                            };
                    const beforeDisplay = display(left, baseLayout, false);
                    const afterDisplay = display(right, candidateLayout, true);
                    const beforeDisplayCanonical = canonical(beforeDisplay);
                    const afterDisplayCanonical = canonical(afterDisplay);
                    const displayDiffers = beforeDisplayCanonical !== afterDisplayCanonical;
                    if (width === 1000) {
                        total.layouts1000 += 1;
                        if (right) total.drawable1000 += 1;
                        else total.nullLayouts1000 += 1;
                        total.nodes += values.changed.length + values.correct;
                        total.changedNodes += values.changed.length;
                        total.correctNodes += values.correct;
                        displayChanged = displayDiffers;
                        if (displayChanged) widths.push(320, 1600);
                        if (displayChanged && values.changed.length === 0) total.formattingOnlyOccurrences += 1;
                    }
                    else total.extraLayouts += 1;
                    if (right) {
                        for (const datum of [...right.nodes, ...right.links]) {
                            const amount = formatted(candidateLayout, "exact", datum.value, before.currency);
                            // Independent round-trip oracle: no candidate precision rule/classifier is reused.
                            // Every rendered numeric amount must recover the exact frozen JS Number, including sign.
                            const numeric = amount.replaceAll(/[^\d.,-]/gu, "");
                            assert.notEqual(numeric, "", `Missing exact numeric display ${coordinate}`);
                            assert.ok(Object.is(Number(numeric.replaceAll(",", "")), datum.value), `Exact displayed amount lost source precision ${coordinate}: ${amount}`);
                            total.formattingChecks += 1;
                        }
                    }
                    layouts.push({ width, geometryHash: hash(geometryCanonical), valuesHash: digest(right?.nodes.map(({ id, value }) => ({ id, value })) ?? null), beforeDisplayHash: hash(beforeDisplayCanonical), afterDisplayHash: hash(afterDisplayCanonical), corrections: values.changed });
                }
                equal(capture.row, input.row, "Input row mutated");
                assert.equal(originalRowHash, digest(capture.row), "Source facts/provenance mutated by layout");
                const prior = aliases.get(coordinate) ?? [];
                prior.push({ population: population.label, inputHash });
                aliases.set(coordinate, prior);
                const record = { population: population.label, coordinate, inputHash, fullSnapshotHash: graphHash, rowHash: originalRowHash, state: before.state, layouts };
                const recordLine = `${JSON.stringify(record)}\n`;
                occurrenceHasher.update(recordLine);
                if (!output.write(recordLine)) await once(output, "drain");
                const cell = `${capture.basis}|${capture.period_type}|${capture.statement}`;
                cells[cell] = (cells[cell] ?? 0) + 1;
                records += 1;
                total.occurrences += 1;
                if (displayChanged) total.changedOccurrences += 1;
                if (records % 10000 === 0) console.error(`${population.label}: ${records}/${population.expected}, total=${total.occurrences}, elapsed=${Math.round((Date.now() - started) / 1000)}s, rss=${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
            }
            const captureHash = hasher.digest("hex");
            assert.equal(captureHash, manifest.files[filename].sha256, `Frozen capture changed: ${filename}`);
            assert.equal(records, population.expected, `Missing occurrences: ${filename}`);
            populations.push({ ...population, completed: records, captureHash, cells, ciks: [...ciks].sort(), occurrenceHash: occurrenceHasher.digest("hex") });
        }
        output.end();
        await done;
        equal(await sourcePin(baseRoot), pins.baseline, "Baseline changed during execution");
        equal(await sourcePin(candidateRoot), pins.candidate, "Candidate changed during execution");
        const aliasHasher = createHash("sha256");
        let crossPopulationCoordinates = 0;
        let differingInputCoordinates = 0;
        for (const [coordinate, occurrences] of [...aliases].sort(([a], [b]) => a.localeCompare(b))) {
            aliasHasher.update(`${canonical({ coordinate, occurrences })}\n`);
            if (occurrences.length > 1) crossPopulationCoordinates += 1;
            if (new Set(occurrences.map(item => item.inputHash)).size > 1) differingInputCoordinates += 1;
        }
        assert.equal(await hashFile(fileURLToPath(import.meta.url)), scriptHash, "Proof script changed during execution");
        const receipt = {
            status: "PASS", scope: "Frozen retained occurrence populations, segment OFF only; not a global simultaneous snapshot, browser screenshot proof, prod check, backfill or history execution",
            baselineRoot: baseRoot, candidateRoot, sourcePins: pins, scriptHash, captureManifestHash: hash(manifestBytes),
            widths: "1000 for every occurrence including null layouts; 320 and 1600 additionally for EVERY occurrence with corrected D3 node values or changed exact formatting",
            allowedDifference: "Only layout node.value; independently equal to the delivered pre-D3 graph's signed value. Every raw fact/member node source-verified; synthetic values use delivered graph unchanged. All other layout fields and link paths/widths/kinds/coordinates exactly equal.",
            total, populations, aliases: { uniqueCoordinates: aliases.size, crossPopulationCoordinates, differingInputCoordinates, sha256: aliasHasher.digest("hex") },
            skipped: 0, mismatches: 0, elapsedSeconds: (Date.now() - started) / 1000, occurrencesFileHash: await hashFile(outputPath), peakRssBytes: process.resourceUsage().maxRSS * 1024,
        };
        await writeFile(resolve(outDir, "receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });
        return receipt;
    }
    finally {
        output.destroy();
        await done.catch(() => undefined);
        await Promise.all([base.close(), candidate.close(), baseLayout.close(), candidateLayout.close()]);
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [baseRoot, corpusDir, outDir] = process.argv.slice(2);
    if (!baseRoot || !corpusDir || !outDir) throw new Error("Expected BASE_ROOT CORPUS_DIR NEW_OUT_DIR");
    const receipt = await verify({ baseRoot: resolve(baseRoot), corpusDir: resolve(corpusDir), outDir: resolve(outDir) });
    console.log(JSON.stringify({ status: receipt.status, total: receipt.total, aliases: receipt.aliases }));
}
