#!/usr/bin/env node
/**
 * Segment composition identity proof at the unchanged PURE function boundary. No invented segment samples.
 * For every population coordinate the separate policy proof establishes the exact pre-segment graph. Here the
 * unchanged transform + all transitive calculation helpers + unchanged remaining arguments establish identical
 * output for ANY ordered segment page (including negative/multi-axis/partial data) outside authorized suppression.
 * This is a source/argument theorem, not a claim that incoherent captures were stitched into one DB snapshot.
 * Usage: node scripts/segment-boundary-proof.mjs <base-root> <candidate-root> <out.json>
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { hash } from "./flow-corpus-audit.mjs";

function parse(text) {
    return ts.createSourceFile("boundary.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function declaration(text, name) {
    const source = parse(text);

    for (const statement of source.statements) {
        if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement.getText(source);

        if (!ts.isVariableStatement(statement)) continue;

        const found = statement.declarationList.declarations.find(entry => ts.isIdentifier(entry.name) && entry.name.text === name);

        if (found) return found.getText(source);
    }

    throw new Error(`Missing declaration ${name}`);
}

function segmentCall(text) {
    const source = parse(text);

    const calls = [];

    const visit = (node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "attachSegmentInputs") calls.push(node.arguments.map(arg => arg.getText(source)));

        ts.forEachChild(node, visit);
    };

    visit(source);

    if (calls.length !== 1) throw new Error("Expected exactly one production segment composition call");

    return calls[0];
}

function attachmentGuards(text) {
    const source = parse(text);

    let tests;

    const visit = (node) => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "attachment" && node.initializer && ts.isCallExpression(node.initializer)) {
            const callback = node.initializer.arguments[0];

            if (!ts.isArrowFunction(callback) || !ts.isBlock(callback.body)) throw new Error("Unexpected segment composition callback");

            tests = callback.body.statements.filter(ts.isIfStatement).map(statement => statement.expression.getText(source));
        }

        ts.forEachChild(node, visit);
    };

    visit(source);

    if (!tests) throw new Error("Missing segment attachment callback");

    return tests;
}

export async function prove({ baseRoot, candidateRoot, outPath }) {
    const checks = [];

    const compareFile = async (file) => {
        const before = await readFile(resolve(baseRoot, file), "utf8");

        const after = await readFile(resolve(candidateRoot, file), "utf8");

        checks.push({ afterHash: hash(after), beforeHash: hash(before), file, kind: "whole-module", matches: before === after });

        return { after, before };
    };

    await compareFile("src/lib/financials/flow/segments.ts");

    await compareFile("src/lib/financials/flow/segment-messages.ts");

    await compareFile("src/lib/financials/statements.ts");

    await compareFile("src/lib/format.ts");

    const memberFile = "src/lib/financials/flow/members.ts";

    const memberBefore = await readFile(resolve(baseRoot, memberFile), "utf8");

    const memberAfter = await readFile(resolve(candidateRoot, memberFile), "utf8");

    for (const name of ["membersSumming", "greedySet", "levelPure", "mixesLevels", "isStatementMember", "STATEMENT_MEMBER_PREFIX", "EXACT_SEARCH_LIMIT", "MIX_CHECK_STEPS"]) {
        const before = declaration(memberBefore, name);

        const after = declaration(memberAfter, name);

        checks.push({ afterHash: hash(after), beforeHash: hash(before), file: memberFile, kind: "closed-helper", matches: before === after, name });
    }

    const builderFile = "src/lib/financials/flow/build-flow-graph.ts";

    const toleranceBefore = declaration(await readFile(resolve(baseRoot, builderFile), "utf8"), "residualTolerance");

    const toleranceAfter = declaration(await readFile(resolve(candidateRoot, builderFile), "utf8"), "residualTolerance");

    checks.push({ afterHash: hash(toleranceAfter), beforeHash: hash(toleranceBefore), file: builderFile, kind: "closed-helper", matches: toleranceBefore === toleranceAfter, name: "residualTolerance" });

    const pageFile = "src/components/financials-pages/flow.tsx";

    const pageBefore = await readFile(resolve(baseRoot, pageFile), "utf8");

    const pageAfter = await readFile(resolve(candidateRoot, pageFile), "utf8");

    const queryBefore = declaration(pageBefore, "useFlowSegments");

    const queryAfter = declaration(pageAfter, "useFlowSegments");

    // Exactly the added enable gate is authorized; every actual request field, readiness test and cache argument stays.
    const normalizedQuery = queryAfter.replace("choice, enabled, filing", "choice, filing").replace("    enabled: boolean;\n", "").replace("enabled && segmentId", "segmentId");

    checks.push({ afterHash: hash(queryAfter), beforeHash: hash(queryBefore), file: pageFile, kind: "request-fields-and-readiness", matches: normalizedQuery === queryBefore, normalization: "Remove only added enabled argument/type and its conjunction in active; retain every other byte" });

    const beforeCall = segmentCall(pageBefore);

    const afterCall = segmentCall(pageAfter);

    checks.push({ after: afterCall, before: beforeCall, file: pageFile, kind: "composition-arguments", matches: beforeCall[0] === "built" && afterCall[0] === "flowView.graph" && JSON.stringify(beforeCall.slice(1)) === JSON.stringify(afterCall.slice(1)), graphArgumentEvidence: "Every captured coordinate's original-stage policy proof establishes candidate graph equals authorized original graph before optional enrichment" });

    const guardsBefore = attachmentGuards(pageBefore);

    const guardsAfter = attachmentGuards(pageAfter);

    checks.push({ after: guardsAfter, before: guardsBefore, file: pageFile, kind: "composition-call-eligibility", matches: JSON.stringify(guardsAfter) === JSON.stringify(["flowView.kind !== \"graph\"", ...guardsBefore]), exception: "Only policy-proved totals-only / per-share empty / no-calculation results bypass composition. Legacy no-calculation base graphs have zero nodes: unchanged transform returns inactive for every possible segment page." });

    const receipt = {
        checks,
        conclusion: "For every captured pre-segment graph proved by the population policy receipts, the identical pure transform receives identical remaining arguments and query/readiness inputs. Therefore optional composition is identical for ANY segment rows/ordering/partial marker after only approved provenance/per-share policy. Suppressed results never call it or request unused inputs.",
        graphProofRequirement: "All expected population coordinates completed, zero policy mismatches/skips, exact source/input and full result hashes, independent review required",
        noSnapshotStitching: true,
        quantifiedChoices: ["business", "product", "geographic"],
        sourcePageHashes: { after: hash(pageAfter), before: hash(pageBefore) },
        status: checks.every(check => check.matches) ? "PURE_BOUNDARY_IDENTITY_VERIFIED_PENDING_POPULATION_AND_INDEPENDENT_APPROVAL" : "BLOCKED",
    };

    await writeFile(outPath, `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });

    return receipt;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [baseRoot, candidateRoot, outPath] = process.argv.slice(2);

    if (!outPath) throw new Error("Usage: segment-boundary-proof.mjs <base-root> <candidate-root> <out.json>");

    const receipt = await prove({ baseRoot, candidateRoot, outPath });

    console.log(JSON.stringify(receipt));

    if (receipt.status === "BLOCKED") process.exitCode = 1;
}
