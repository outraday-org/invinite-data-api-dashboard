// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FinancialMetricsTable } from "@/components/financial-metrics/financial-metrics-table";
import { FinancialsFlatTable } from "@/components/financials-presentation/financials-flat-table";
import { ApiStatusView, familyReach, LicensingView, StatusDot, uptimeText } from "@/components/reference/api-status";
import { CompaniesList, companiesSort } from "@/components/reference/companies-list";
import { FiscalPeriodsView, latestFiscalYearEnd } from "@/components/reference/fiscal-periods-card";
import { MetricCatalogLink } from "@/components/reference/metric-catalog-link";
import { ApiRequestError } from "@/lib/api/errors";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { KPI_CATALOG_ROWS } from "@/lib/earnings/extraction-fixtures";
import {
    AAPL_FISCAL_PERIODS,
    ALERT_TYPE_CATALOG_FIXTURE,
    DIVIDEND_TYPE_CATALOG_FIXTURE,
    FILING_ITEM_CATALOG_FIXTURE,
    HALT_REASON_CATALOG_FIXTURE,
    INSIDER_TRANSACTION_CODE_CATALOG_FIXTURE,
    NEWS_KIND_CATALOG_FIXTURE,
    V2_API_STATUS,
    V2_COMPANIES,
    V2_DIVIDENDS,
    V2_EXCHANGE_CATALOG,
    V2_LICENSING,
    V2_MAPPING_RULES,
    V2_METRIC_CATALOG,
    V2_SECTOR_CATALOG,
} from "@/lib/reference/reference-fixtures";
import { dividendsRequest, DividendsView, dividendTypeLabel } from "@/routes/$ticker/dividends/index";
import { CATALOG_SPECS, catalogCountText, catalogSearchSchema, CatalogTable, sectorIndustryRows } from "@/routes/catalog";
import { companiesRequest, sectorFilter } from "@/routes/instruments";
import { holidaysRequest } from "@/routes/market-holidays";

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
    Link: ({ children, params = {}, search, to, ...rest }: Record<string, unknown> & { children: React.ReactNode; params?: Record<string, string>; search?: Record<string, string>; to: string }) => {
        const path = Object.entries(params).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);

        const query = search ? `?${new URLSearchParams(search).toString()}` : "";

        return <a aria-label={rest["aria-label"] as string | undefined} href={`${path}${query}`}>{children}</a>;
    },
}));

// Keep the server functions (TanStack Start) unloaded.
vi.mock("@/lib/api/queries", () => ({
    useAsReportedDetailedPeriod: () => ({ data: null, error: null, isLoading: false }),
    // The flat statement table's "Explain this number" dialog: idle (no value clicked).
    useFinancialVintages: () => ({ data: null, error: null, isLoading: false }),
    useReportedValueLookup: () => ({ data: null, error: null, isLoading: false }),
    useV2Fact: () => ({ data: undefined, error: null, isLoading: false }),
    useV2FactPlaces: () => ({ data: undefined, error: null, isLoading: false }),
    useV2Filing: () => ({ data: undefined, error: null, isLoading: false }),
}));

vi.mock("@/components/ui/credit-hint", async importOriginal => ({
    ...await importOriginal<object>(),
    PlanBadge: () => null,
    usePlanAllows: () => null,
}));

afterEach(cleanup);

const list = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined };

const SECTORS = V2_SECTOR_CATALOG.data.map(entry => entry.sector);

describe("/catalog", () => {
    const metricsSpec = CATALOG_SPECS.metrics;

    it("a metric label's link (?q=<metric_id>) shows that metric alone and says how many were loaded", () => {
        render(<CatalogTable list={{ ...list, rows: V2_METRIC_CATALOG.data }} query="is_total_revenue" scope="all" spec={metricsSpec} />);

        expect(screen.getByText("Total Revenue")).toBeInTheDocument();

        expect(screen.queryByText("Revenue Growth Drivers")).toBeNull();

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("1 of 4 metrics");
    });

    it("while pages are still loading the count says so; no match = its own line", () => {
        expect(catalogCountText(4, 4, "metrics", false)).toBe("4 metrics");

        expect(catalogCountText(4, 200, "metrics", true)).toBe("4 of 200+ metrics");

        render(<CatalogTable list={{ ...list, rows: V2_METRIC_CATALOG.data }} query="zzz" scope="all" spec={metricsSpec} />);

        expect(screen.getByText("No metrics match \"zzz\".")).toBeInTheDocument();
    });

    it("a failed first page is an error state, never an empty catalog", () => {
        render(<CatalogTable list={{ ...list, error: new Error("Network down"), rows: [] }} query={undefined} scope="all" spec={metricsSpec} />);

        expect(screen.getByText("Failed to load the metrics")).toBeInTheDocument();

        expect(screen.queryByText("No metrics.")).toBeNull();
    });

    it("a statement metric links its mapping rules; a derived one has none", () => {
        render(<CatalogTable list={{ ...list, rows: V2_METRIC_CATALOG.data }} query={undefined} scope="all" spec={metricsSpec} />);

        const revenue = screen.getByText("Total Revenue").closest("tr")!;

        expect(within(revenue).getByRole("link", { name: "Mapping rules" })).toHaveAttribute("href", "/catalog?metric=is_total_revenue&tab=mapping-rules");

        expect(within(screen.getByText("Gross Margin").closest("tr")!).queryByRole("link")).toBeNull();

        expect(within(screen.getByText("Gross Margin").closest("tr")!).getByText("Derived")).toBeInTheDocument();
    });

    it("mapping rules: concept or formula, the parent, and the next page while it loads", () => {
        render(<CatalogTable list={{ ...list, hasNextPage: true, rows: V2_MAPPING_RULES.data }} query={undefined} scope="all" spec={CATALOG_SPECS["mapping-rules"]} />);

        expect(screen.getByText("us_gaap:AccountsNotesAndLoansReceivableNetCurrent (primary)")).toBeInTheDocument();

        expect(screen.getByText("bs_common_shareholders_equity + bs_additional_paid_in_capital")).toBeInTheDocument();

        const parent = screen.getByText("bs_total_receivables_current").closest("td")!;

        expect(within(parent).getByText("Total Receivables, Current")).toBeInTheDocument();

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("2 of 2+ mapping rules");
    });
});

describe("/catalog exchanges and sectors (Data API 11.2)", () => {
    it("an exchange row shows its counts and links the companies and instruments on it", () => {
        render(<CatalogTable list={{ ...list, rows: V2_EXCHANGE_CATALOG.data }} query={undefined} scope="all" spec={CATALOG_SPECS.exchanges} />);

        const nasdaq = screen.getByText("Nasdaq").closest("tr")!;

        expect(within(nasdaq).getByText("3,300")).toBeInTheDocument();

        expect(within(nasdaq).getByRole("link", { name: "Companies" })).toHaveAttribute("href", "/instruments?exchange=XNAS&view=companies");

        expect(within(nasdaq).getByRole("link", { name: "Instruments" })).toHaveAttribute("href", "/instruments?exchange=XNAS");

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("2 exchanges");
    });

    it("every industry is its own row with its sector; the filter searches industries and sectors", () => {
        const rows = sectorIndustryRows(V2_SECTOR_CATALOG.data);

        expect(rows.map(row => row.industry)).toEqual(["Software - Application", "Semiconductors", "Biotechnology"]);

        render(<CatalogTable list={{ ...list, rows }} query="biotech" scope="all" spec={CATALOG_SPECS.sectors} />);

        expect(screen.queryByText("Semiconductors")).toBeNull();

        const biotech = screen.getByText("Biotechnology").closest("tr")!;

        expect(within(biotech).getByText("300")).toBeInTheDocument();

        expect(within(biotech).getByText("Healthcare")).toBeInTheDocument();

        expect(within(biotech).queryByRole("link")).toBeNull();

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("1 of 3 industries");
    });

    it("a sector name in the filter keeps that sector's industries", () => {
        render(<CatalogTable list={{ ...list, rows: sectorIndustryRows(V2_SECTOR_CATALOG.data) }} query="healthcare" scope="all" spec={CATALOG_SPECS.sectors} />);

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("1 of 3 industries");
    });

    it("the KPIs tab lists sector, KPI, unit and period kinds; a kpi_key keeps that KPI alone (Data API 12.1)", () => {
        render(<CatalogTable list={{ ...list, rows: KPI_CATALOG_ROWS }} query={undefined} scope="all" spec={CATALOG_SPECS.kpis} />);

        const row = screen.getByText("Load factor").closest("tr");

        expect(row).not.toBeNull();

        expect(within(row as HTMLElement).getByText("airlines")).toBeInTheDocument();

        expect(within(row as HTMLElement).getByText("load_factor")).toBeInTheDocument();

        expect(within(row as HTMLElement).getByText("Percent")).toBeInTheDocument();

        expect(within(row as HTMLElement).getByText("Quarter, Year")).toBeInTheDocument();

        cleanup();

        render(<CatalogTable list={{ ...list, rows: KPI_CATALOG_ROWS }} query="net_interest_margin" scope="all" spec={CATALOG_SPECS.kpis} />);

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("1 of 2 KPIs");
    });
});

describe("metric catalog links on financial metric labels", () => {
    it("a catalog metric links /catalog?q=<id>; an as-reported concept gets no link", () => {
        render(
            <>
                <MetricCatalogLink label="Total Revenue" metricId="is_total_revenue" />
                <MetricCatalogLink label="Revenues" metricId="us-gaap:Revenues" />
            </>,
        );

        expect(screen.getByRole("link", { name: "Total Revenue in the metric catalog" })).toHaveAttribute("href", "/catalog?q=is_total_revenue");

        expect(screen.queryByRole("link", { name: "Revenues in the metric catalog" })).toBeNull();
    });

    it("a statement line links its metric; an as-reported concept line gets none", () => {
        render(<FinancialsFlatTable columns={[{ label: "FY2025", title: "" }]} lines={[{ id: "is_total_revenue", label: "Total Revenue", values: [] }, { id: "Revenues", label: "Revenues", values: [] }]} />);

        expect(screen.getAllByRole("link")).toHaveLength(1);

        expect(screen.getByRole("link", { name: "Total Revenue in the metric catalog" })).toHaveAttribute("href", "/catalog?q=is_total_revenue");
    });

    it("the ratios table links the metric named in its first column", () => {
        render(<FinancialMetricsTable periodLabels={["FY2025"]} rows={[{ group: "Gross Margin Pct", key: "ratio_gross_margin_pct:profitability", label: "Profitability", metricId: "ratio_gross_margin_pct", values: { FY2025: 46.2 } }]} />);

        expect(screen.getByRole("link", { name: "Gross Margin Pct in the metric catalog" })).toHaveAttribute("href", "/catalog?q=ratio_gross_margin_pct");
    });
});

describe("/instruments Companies tab (`GET /v1/companies`)", () => {
    it("rows link the ticker page and the filer page; sector and fiscal year end shown", () => {
        render(<CompaniesList {...list} hasNextPage pages={[V2_COMPANIES]} scope="us" />);

        expect(screen.getByRole("link", { name: "AAPL" })).toHaveAttribute("href", "/AAPL");

        const googl = screen.getByRole("link", { name: "GOOGL" }).closest("tr")!;

        expect(within(googl).getByRole("link", { name: "0001652044" })).toHaveAttribute("href", "/sec/1652044");

        expect(within(googl).getByText("Dec 31")).toBeInTheDocument();

        expect(within(googl).getByText("Nasdaq")).toBeInTheDocument();

        expect(screen.getByRole("button", { name: /load more/i })).toBeInTheDocument();
    });

    it("the shared search, exchange and sort map to the companies operation; the sector is its own", () => {
        expect(companiesRequest({ exchange: "XNAS", q: "apple", sector: "Technology", sort: "-symbol", view: "companies" }, SECTORS)).toEqual({
            enabled: true,
            exchange: ["XNAS"],
            limit: 50,
            q: "apple",
            sector: ["Technology"],
            sort: "-ticker",
        });

        expect(companiesSort(undefined)).toBeUndefined();

        expect(companiesSort("name")).toBe("name");
    });

    it("the sector filters only when `/v1/catalog/sectors` names it; a sector in the URL waits for that list", () => {
        expect(sectorFilter("Technology", SECTORS)).toBe("Technology");

        expect(sectorFilter("Crypto", SECTORS)).toBeUndefined();

        expect(sectorFilter("Technology", undefined)).toBeUndefined();

        // An unknown sector: no filter, the list is asked.
        expect(companiesRequest({ sector: "Crypto", view: "companies" }, SECTORS)).toMatchObject({ enabled: true, sector: undefined });

        // The sector list still loading: no unfiltered page first.
        expect(companiesRequest({ sector: "Technology", view: "companies" }, undefined)).toMatchObject({ enabled: false });

        // No sector in the URL: asked at once.
        expect(companiesRequest({ view: "companies" }, undefined)).toMatchObject({ enabled: true, sector: undefined });
    });
});

describe("status widget (`/status`, `/status/licensing`)", () => {
    it("formats uptime as a percentage", () => {
        expect(uptimeText(0.989)).toBe("98.9%");

        expect(uptimeText(null)).toBe("—");
    });

    it("the account card lists every product, the universe and the docs groups", () => {
        render(<ApiStatusView overall="degraded" status={V2_API_STATUS} />);

        const macro = screen.getByText("Macro").closest("tr")!;

        expect(within(macro).getAllByText("—").length).toBeGreaterThanOrEqual(2);

        const news = screen.getByText("News").closest("tr")!;

        expect(within(news).getByText("Outage")).toBeInTheDocument();

        expect(within(news).getAllByText("98.3%")).toHaveLength(2);

        expect(screen.getByTestId("api-status-universe")).toHaveTextContent("6,023 listed companies");

        expect(screen.getByText("Per API group: uptime and latency")).toBeInTheDocument();

        expect(screen.getByText("≤ 800 ms")).toBeInTheDocument();
    });

    it("`services: null` = no table, a sentence", () => {
        render(<ApiStatusView overall="unknown" status={{ ...V2_API_STATUS, groups: null, services: null }} />);

        expect(screen.getByText("The API states no product status right now.")).toBeInTheDocument();

        expect(screen.getByText("Status unavailable")).toBeInTheDocument();
    });

    it.each([
        ["operational", "All services operational", "bg-emerald-500"],
        ["degraded", "Partial service disruption", "bg-amber-500"],
        ["outage", "API outage", "bg-destructive"],
        ["unknown", "Status unavailable", "bg-muted-foreground/40"],
    ] as const)("the sidebar dot presents %s by colour and accessible text", (status, label, color) => {
        render(<StatusDot status={status} />);

        expect(screen.getByTestId("api-status-dot")).toHaveAttribute("title", label);

        expect(screen.getByRole("img", { name: label }).firstElementChild).toHaveClass(color);
    });

    it("licensing: the plan's rights and the routes it reaches per family", () => {
        render(<LicensingView licensing={V2_LICENSING} plan="standard" />);

        const rights = within(screen.getByTestId("licensing-rights"));

        expect(rights.getByText("AI retrieval (RAG)").closest("li")).toHaveTextContent("Allowed");

        expect(rights.getByText("Redistribute").closest("li")).toHaveTextContent("Allowed");

        expect(rights.getByText("Audio").closest("li")).toHaveTextContent("Not on your plan");

        expect(screen.queryByText("Draft")).toBeNull();

        expect(screen.getByTestId("licensing-internal-use")).toHaveTextContent(V2_LICENSING.notes.internal_use);

        expect(familyReach(V2_LICENSING.families, "standard")).toEqual([
            { family: "company", reachable: 2, total: 2 },
            { family: "financials", reachable: 1, total: 2 },
            { family: "earnings_calls", reachable: 0, total: 2 },
            { family: "alerts", reachable: 2, total: 2 },
            { family: "websocket", reachable: 0, total: 1 },
        ]);
    });

    it.each([true, false, undefined] as const)("licensing preserves terms without displaying counsel workflow (%s)", (signedOff) => {
        const legacy = { ...V2_LICENSING, counsel_signed_off: signedOff ?? false };

        const { counsel_signed_off: _legacyWorkflow, ...candidate } = legacy;

        const response = signedOff === undefined ? candidate : legacy;

        render(<LicensingView licensing={response} plan="standard" />);

        expect(screen.queryByText("Draft")).toBeNull();

        expect(screen.queryByText(/counsel|signed off|approved/i)).toBeNull();

        expect(screen.getByText(`Policy ${V2_LICENSING.policy_version}`)).toBeInTheDocument();

        expect(screen.getByText(V2_LICENSING.resale)).toBeInTheDocument();

        expect(screen.getByTestId("licensing-internal-use")).toHaveTextContent(V2_LICENSING.notes.internal_use);

        const rights = within(screen.getByTestId("licensing-rights"));

        expect(rights.getByText("Redistribute").closest("li")).toHaveTextContent("Allowed");

        expect(rights.getByText("Audio").closest("li")).toHaveTextContent("Not on your plan");

        if (signedOff === undefined) expect(response).not.toHaveProperty("counsel_signed_off");
    });

    it("licensing on ENTERPRISE: training and redistribution through the API are granted by contract", () => {
        render(<LicensingView licensing={V2_LICENSING} plan="enterprise" />);

        const rights = within(screen.getByTestId("licensing-rights"));

        expect(rights.getByText("Model training").closest("li")).toHaveTextContent("By contract");

        expect(rights.getByText("Redistribute through your API").closest("li")).toHaveTextContent("By contract");

        expect(rights.getByText("Redistribute").closest("li")).toHaveTextContent("Allowed");

        expect(rights.getByText("Resell").closest("li")).toHaveTextContent("Not on your plan");
    });
});

describe("licensing below STANDARD (Data API 17.0)", () => {
    it("LITE is internal use: no right of the matrix", () => {
        render(<LicensingView licensing={V2_LICENSING} plan="lite" />);

        const rights = within(screen.getByTestId("licensing-rights"));

        expect(rights.getByText("Display").closest("li")).toHaveTextContent("Not on your plan");
    });

    it("pay as you go reads the LITE column (internal use) and reaches the routes LITE reaches", () => {
        // A LITE column that differs from FREE's proves which one is read (the policy's two rows are equal today).
        const liteDisplays = { ...V2_LICENSING, tiers: { ...V2_LICENSING.tiers, lite: { ...V2_LICENSING.tiers.lite, display: true } } };

        render(<LicensingView licensing={liteDisplays} plan="payg" />);

        const rights = within(screen.getByTestId("licensing-rights"));

        expect(rights.getByText("Display").closest("li")).toHaveTextContent("Allowed");

        expect(screen.getByText("Pay as you go plan")).toBeInTheDocument();

        if ("freeTrial" in OPERATIONS.getMe) {
            expect(screen.getByText("The API does not publish route eligibility for this account plan.")).toBeInTheDocument();

            expect(screen.queryByText("Tier-eligible routes")).toBeNull();
        }
        else {
            expect(familyReach(V2_LICENSING.families, "payg")).toEqual(familyReach(V2_LICENSING.families, "lite"));

            expect(familyReach(V2_LICENSING.families, "payg")[1]).toMatchObject({ reachable: 0, total: 2 });
        }
    });

    it("counts nominal Free trial eligibility without claiming media is available", () => {
        expect(familyReach(V2_LICENSING.families, "free")).toEqual([
            { family: "company", reachable: 2, total: 2 },
            { family: "financials", reachable: 2, total: 2 },
            { family: "earnings_calls", reachable: "freeTrial" in OPERATIONS.getMe ? 2 : 1, total: 2 },
            { family: "alerts", reachable: 0, total: 2 },
            { family: "websocket", reachable: 0, total: 1 },
        ]);

        expect(familyReach(V2_LICENSING.families, "pro")[2]).toMatchObject({ reachable: 2, total: 2 });
    });
});

describe("overview: fiscal periods (`/v1/fiscal-periods`)", () => {
    it("newest first, 8 shown, Show all; the latest fiscal year end from the newest Q4", () => {
        render(<FiscalPeriodsView error={null} isLoading={false} periods={AAPL_FISCAL_PERIODS} ticker="AAPL" />);

        expect(screen.getByText("The latest fiscal year ended Sep 27, 2025. Each fiscal quarter with the calendar quarter it falls in.")).toBeInTheDocument();

        const firstRow = screen.getAllByRole("row")[1];

        expect(firstRow).toHaveTextContent("FY2026 Q2");

        expect(firstRow).toHaveTextContent("2026 Q1");

        expect(screen.queryByText("FY2024 Q1")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Show all 10" }));

        expect(screen.getByText("FY2024 Q1")).toBeInTheDocument();

        expect(latestFiscalYearEnd([])).toBeNull();
    });
});

describe("dividends and holidays filters", () => {
    it("dividends: type in words (unknown code as itself), range sent as ex_date, a swapped range ordered", () => {
        render(<DividendsView {...list} filtered={false} pages={[V2_DIVIDENDS]} ticker="AAPL" typeName={code => DIVIDEND_TYPE_CATALOG_FIXTURE.data.find(row => row.code === code)?.name ?? code} />);

        expect(screen.getByText("Regular cash")).toBeInTheDocument();

        expect(screen.getByText("Special cash")).toBeInTheDocument();

        expect(screen.getByText("XX")).toBeInTheDocument();

        expect(dividendTypeLabel(null)).toBe("—");

        expect(dividendsRequest("AAPL", { from: "2026-01-01", sort: "pay_date", to: "2025-01-01" })).toEqual({
            exDateGte: "2025-01-01",
            exDateLte: "2026-01-01",
            limit: 40,
            sort: "pay_date",
            symbol: "AAPL",
        });

        expect(dividendsRequest("AAPL", {})).toMatchObject({ exDateGte: undefined, sort: "-ex_date" });
    });

    it("dividends: each amount in the currency it was declared in, a bare number when none is stated", () => {
        const [first] = V2_DIVIDENDS.data;

        const rows = [
            { ...first, cash_amount: 0.97, currency: "CAD" },
            { ...first, cash_amount: 0.53, currency: "USD" },
            { ...first, cash_amount: 0.4321, currency: null },
        ];

        render(<DividendsView {...list} filtered={false} pages={[{ ...V2_DIVIDENDS, data: rows }]} ticker="ENB" />);

        expect(screen.getByTitle("CAD")).toHaveTextContent(/^CA\$0\.97$/);

        expect(screen.getByTitle("USD")).toHaveTextContent(/^\$0\.53$/);

        expect(screen.getByTitle("Currency not stated")).toHaveTextContent(/^0\.4321$/);
    });

    it("dividends: an empty range says so", () => {
        render(<DividendsView {...list} filtered pages={[{ ...V2_DIVIDENDS, data: [] }]} ticker="AAPL" />);

        expect(screen.getByText("No dividends with an ex-date in this range.")).toBeInTheDocument();
    });

    it("dividends: a 404 not_covered is a notice in the API's words, not 'Failed to load' (UI walk F093)", () => {
        const error = new ApiRequestError(404, { error: "not_covered", message: "No dividend data is available for VOO." });

        render(<DividendsView {...list} error={error} filtered={false} pages={[]} ticker="VOO" />);

        expect(screen.getByText("No dividend data is available for VOO.")).toBeInTheDocument();

        expect(screen.getByText("Not covered")).toBeInTheDocument();

        expect(screen.queryByText("Failed to load dividends")).toBeNull();
    });

    it("holidays: the range narrows the tab, never leaves it", () => {
        const today = "2026-11-21";

        expect(holidaysRequest({}, today)).toEqual({ dateGte: today, dateLte: undefined, limit: 40, sort: "date" });

        expect(holidaysRequest({ from: "2027-01-01", to: "2027-12-31" }, today)).toMatchObject({ dateGte: "2027-01-01", dateLte: "2027-12-31" });

        expect(holidaysRequest({ from: "2020-01-01" }, today)).toMatchObject({ dateGte: today });

        expect(holidaysRequest({ tab: "past" }, today)).toEqual({ dateGte: undefined, dateLte: "2026-11-20", limit: 40, sort: "-date" });

        expect(holidaysRequest({ from: "2024-01-01", tab: "past", to: "2024-12-31" }, today)).toMatchObject({ dateGte: "2024-01-01", dateLte: "2024-12-31" });

        expect(holidaysRequest({ tab: "past", to: "2030-01-01" }, today)).toMatchObject({ dateLte: "2026-11-20" });

        // A swapped range is put in order.
        expect(holidaysRequest({ from: "2027-12-31", to: "2027-01-01" }, today)).toMatchObject({ dateGte: "2027-01-01", dateLte: "2027-12-31" });
    });
});

describe("SDK 13 catalog tabs", () => {
    it("alert types show the complete live fixture and link the exact create/payload type", () => {
        render(<CatalogTable list={{ ...list, rows: ALERT_TYPE_CATALOG_FIXTURE.data }} query="halt" scope="all" spec={CATALOG_SPECS["alert-types"]} />);

        expect(screen.getByTestId("catalog-count")).toHaveTextContent(`1 of ${ALERT_TYPE_CATALOG_FIXTURE.data.length} alert types`);

        expect(screen.getByRole("link", { name: "halt" })).toHaveAttribute("href", "/alerts/new?type=halt");

        expect(screen.getByRole("link", { name: "Webhook" })).toHaveAttribute("href", "/alerts/webhooks/reference?type=halt");

        for (const label of ["Type", "Name", "Family", "Subjects", "Coverage", "Required fields", "Minimum tier", "Plan per event"]) expect(screen.getByRole("columnheader", { name: label })).toBeInTheDocument();
    });

    it("event plans expand on demand for vocabulary-heavy alert types", () => {
        render(<CatalogTable list={{ ...list, rows: ALERT_TYPE_CATALOG_FIXTURE.data }} query="news" scope="all" spec={CATALOG_SPECS["alert-types"]} />);

        const disclosure = screen.getByText("13 event plans").closest("details")!;

        expect(disclosure).not.toHaveAttribute("open");

        fireEvent.click(screen.getByText("13 event plans"));

        expect(disclosure).toHaveAttribute("open");

        expect(within(disclosure).getByText("earnings_results")).toBeInTheDocument();

        expect(within(disclosure).getAllByText("standard").length).toBeGreaterThan(0);
    });

    it("news vocabulary keeps group+value identity and q searches names/descriptions", () => {
        const rows = NEWS_KIND_CATALOG_FIXTURE.data.filter(row => row.group === "topic");

        render(<CatalogTable list={{ ...list, rows }} query="other" scope="topic" spec={CATALOG_SPECS["news-kinds"]} />);

        expect(screen.getByText("topic")).toBeInTheDocument();

        expect(screen.queryByText("kind")).toBeNull();

        expect(screen.getByTestId("catalog-count")).toHaveTextContent("1 of 9 news kinds");

        expect(catalogSearchSchema.parse({ group: "topic", tab: "news-kinds" })).toMatchObject({ group: "topic", tab: "news-kinds" });

        expect(catalogSearchSchema.parse({ group: "unknown", tab: "news-kinds" }).group).toBeUndefined();
    });

    it("invalid groups keep Every group and use an explicit default tab only when needed", () => {
        expect(catalogSearchSchema.parse({})).toEqual({});

        expect(catalogSearchSchema.parse({ group: undefined })).toEqual({ group: undefined });

        expect(catalogSearchSchema.parse({ group: "topic" })).toEqual({ group: "topic" });

        expect(catalogSearchSchema.parse({ group: "unknown" })).toMatchObject({ group: undefined, tab: "metrics" });

        expect(catalogSearchSchema.parse({ group: "unknown", q: "keep" })).toMatchObject({ group: undefined, q: "keep", tab: "metrics" });

        expect(catalogSearchSchema.parse({ group: "unknown", tab: "news-kinds" })).toMatchObject({ group: undefined, tab: "news-kinds" });

        expect(catalogSearchSchema.parse({ group: "unknown", tab: "unknown" })).toMatchObject({ group: undefined, tab: "metrics" });

        for (const group of [null, true, 42, ["topic"]]) {
            expect(catalogSearchSchema.parse({ group })).toMatchObject({ group: undefined, tab: "metrics" });
        }

        // The older invalid-tab-only normalization is outside this group-specific change.
        expect(catalogSearchSchema.parse({ tab: "unknown" })).toEqual({ tab: undefined });
    });

    it("halt and dividend tables show catalog labels and descriptions with their codes", () => {
        const view = render(<CatalogTable list={{ ...list, rows: HALT_REASON_CATALOG_FIXTURE.data }} query="T1" scope="all" spec={CATALOG_SPECS["halt-reasons"]} />);

        expect(screen.getByText("News pending")).toBeInTheDocument();

        expect(screen.getByText("T1")).toBeInTheDocument();

        view.unmount();

        render(<CatalogTable list={{ ...list, rows: DIVIDEND_TYPE_CATALOG_FIXTURE.data }} query="CD" scope="all" spec={CATALOG_SPECS["dividend-types"]} />);

        expect(screen.getByText("Regular cash")).toBeInTheDocument();

        expect(screen.getByText("CD")).toBeInTheDocument();
    });

    it("8-K item and Form 4 code tables: the text filter finds a row by its code, title or meaning", () => {
        const view = render(<CatalogTable list={{ ...list, rows: FILING_ITEM_CATALOG_FIXTURE.data }} query="2.02" scope="all" spec={CATALOG_SPECS["form-8k-items"]} />);

        expect(screen.getByText("Results of Operations and Financial Condition")).toBeInTheDocument();

        expect(screen.queryByText("Entry into a Material Definitive Agreement")).toBeNull();

        view.unmount();

        render(<CatalogTable list={{ ...list, rows: INSIDER_TRANSACTION_CODE_CATALOG_FIXTURE.data }} query="purchase" scope="all" spec={CATALOG_SPECS["form4-transaction-codes"]} />);

        expect(screen.getByText("Open market or private purchase")).toBeInTheDocument();
    });
});
