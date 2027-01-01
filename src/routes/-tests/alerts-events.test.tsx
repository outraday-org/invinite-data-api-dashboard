// @vitest-environment jsdom
import type * as React from "react";

import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AlertDetailView } from "@/components/alerts/alert-detail-view";
import {
    AlertEventsView,
    SingleEventView,
} from "@/components/alerts/alert-events-view";
import { eventsNewestFirst } from "@/lib/alerts/alert-view";
import {
    ALERT_DIVIDEND,
    ALERT_EARNINGS_CALL,
    ALERT_FILING,
    ALERT_HELD_ZONE,
    ALERT_INDICATOR,
    ALERT_NEWS_KEYWORD,
    ALERT_PRICE,
    EVENT_TEST,
    EVENTS_PAGE_FIXTURE,
    fixtureEvent,
} from "@/lib/alerts/alerts-fixtures";
import { ApiRequestError } from "@/lib/api/errors";
import { ALERT_TYPE_FIELDS } from "@/lib/api/operations.gen";
import { LiveStatus } from "@/routes/alerts/events";
import { plansAlerts } from "@/routes/alerts/route";

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
    Link: ({
        children,
        params,
        search,
        to,
    }: {
        children: React.ReactNode;
        params?: Record<string, string>;
        search?: Record<string, string>;
        to: string;
    }) => (
        <a
            href={`${Object.entries(params ?? {}).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}${search ? `?${new URLSearchParams(search).toString()}` : ""}`}
        >
            {children}
        </a>
    ),
    Outlet: () => null,
}));

afterEach(cleanup);

const listState = {
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    isLoading: false,
    onLoadMore: vi.fn(),
};

describe("/alerts/events (the feed)", () => {
    it("preserves customer metadata keys and scalar values verbatim", () => {
        render(
            <AlertDetailView
                alert={{
                    ...ALERT_PRICE,
                    metadata: {
                        customer_id: "customer_A",
                        featureEnabled: false,
                        threshold: 0,
                    },
                }}
                busy={false}
                onAction={vi.fn()}
                onEdit={vi.fn()}
            />,
        );

        expect(screen.getByText("customer_id")).toBeInTheDocument();

        expect(screen.getByText("featureEnabled")).toBeInTheDocument();

        expect(screen.getByText("customer_A")).toBeInTheDocument();

        expect(screen.getByText("No")).toBeInTheDocument();

        expect(screen.getAllByText("0").length).toBeGreaterThan(0);
    });

    it("renders typed fire details with schema descriptions and raw JSON in a disclosure", () => {
        const payload = ALERT_TYPE_FIELDS.price.firedExample;

        const event = fixtureEvent("evt_price", { payload });

        const { container } = render(
            <SingleEventView
                error={null}
                event={event}
                isLoading={false}
                onClose={vi.fn()}
                onRetry={vi.fn()}
            />,
        );

        const details = screen.getByTestId("fired-details");

        expect(details).toHaveTextContent("Price level (price)");

        expect(details).toHaveTextContent(payload.reason.summary);

        expect(
            within(details).getByText("Trigger price").closest("[title]"),
        ).toHaveAttribute(
            "title",
            ALERT_TYPE_FIELDS.price.firedDetails.find(
                field => field.name === "trigger_price",
            )!.description,
        );

        expect(details).toHaveTextContent(
            String(payload.reason.details.trigger_price),
        );

        expect(container.querySelector("details")).not.toHaveAttribute("open");

        fireEvent.click(screen.getByText("Raw payload (the data of the webhook)"));

        expect(container.querySelector("details")).toHaveAttribute("open");
    });

    it("labels only known metric identities and copies the original fire payload", () => {
        const original = ALERT_TYPE_FIELDS.fundamental_metric.firedExample;

        const sample = original.reason.details.metrics[0];

        const payload = {
            ...original,
            reason: {
                ...original.reason,
                details: {
                    ...original.reason.details,
                    metrics: [
                        { ...sample, metric_id: "is_total_revenue" },
                        { ...sample, metric_id: "legacy_metric" },
                    ],
                },
            },
        };

        const raw = JSON.stringify(payload, null, 2);

        render(<SingleEventView error={null} event={fixtureEvent("evt_metrics", { payload })} isLoading={false} onClose={vi.fn()} onRetry={vi.fn()} />);

        const details = within(screen.getByTestId("fired-details"));

        expect(details.getByText("Total Revenue")).toBeVisible();

        expect(details.getByText("legacy_metric")).toBeVisible();

        expect(details.queryByText("is_total_revenue")).toBeNull();

        const writeText = vi.fn(() => Promise.resolve());

        vi.stubGlobal("navigator", { clipboard: { writeText } });

        try {
            fireEvent.click(screen.getByText("Raw payload (the data of the webhook)"));

            fireEvent.click(screen.getByRole("button", { name: "Copy the payload as JSON" }));

            expect(writeText).toHaveBeenCalledWith(raw);
        }
        finally {
            vi.unstubAllGlobals();
        }
    });

    it("links the filing a fire names, in a new tab", () => {
        const payload = ALERT_TYPE_FIELDS.filing.firedExample;

        render(<SingleEventView error={null} event={fixtureEvent("evt_filing", { payload })} isLoading={false} onClose={vi.fn()} onRetry={vi.fn()} />);

        const link = within(screen.getByTestId("fired-details")).getByRole("link");

        expect(link).toHaveAttribute("href", payload.reason.details.url);

        expect(link).toHaveAttribute("target", "_blank");
    });

    it("omits absent optional fire details on historical or test events", () => {
        const original = ALERT_TYPE_FIELDS.filing.firedExample;

        const { items: _items, ...details } = original.reason.details;

        const event = fixtureEvent("evt_historical", {
            payload: { ...original, reason: { ...original.reason, details } },
        });

        render(
            <SingleEventView
                error={null}
                event={event}
                isLoading={false}
                onClose={vi.fn()}
                onRetry={vi.fn()}
            />,
        );

        const grid = screen.getByTestId("fired-details");

        expect(within(grid).queryByText("Items")).toBeNull();

        expect(within(grid).getByText("Accession number")).toBeInTheDocument();
    });

    it("non-fire events keep their payload view without typed fire details", () => {
        render(
            <SingleEventView
                error={null}
                event={EVENTS_PAGE_FIXTURE.data[1]}
                isLoading={false}
                onClose={vi.fn()}
                onRetry={vi.fn()}
            />,
        );

        expect(screen.queryByTestId("fired-details")).toBeNull();

        expect(screen.getByText("active → triggered")).toBeInTheDocument();
    });

    it("shows the macro release identity and version on a webhook fire", () => {
        const event = fixtureEvent("evt_macro", {
            payload: {
                ...ALERT_TYPE_FIELDS.macro.firedExample,
                reason: {
                    details: {
                        ...ALERT_TYPE_FIELDS.macro.firedExample.reason.details,
                        release_id: "treasury:2026-01-02",
                        source_event_type: "macro.revised",
                        version: 2,
                    },
                    summary: "Ten-year yield above 4 percent",
                },
            },
        });

        render(
            <AlertEventsView
                events={[event]}
                liveIds={new Set()}
                loadedNote="All events"
                operationId="listAlertEvents"
                state={listState}
            />,
        );

        expect(
            screen.getByText(/Treasury:2026-01-02 · version 2/i),
        ).toBeInTheDocument();
    });

    it("newest first; a live event is marked New; a row opens its payload", () => {
        const live = fixtureEvent("evt_09", {
            occurred_at: "2026-11-21T15:00:00Z",
        });

        render(
            <AlertEventsView
                events={eventsNewestFirst([EVENTS_PAGE_FIXTURE], [live])}
                liveIds={new Set(["evt_09"])}
                loadedNote="All 4 events, newest first."
                operationId="listAlertEvents"
                state={listState}
            />,
        );

        const rows = within(screen.getByTestId("alert-events")).getAllByRole(
            "listitem",
        );

        expect(rows.map(row => row.getAttribute("data-event-id"))).toEqual([
            "evt_09",
            "evt_03",
            "evt_02",
            "evt_01",
        ]);

        expect(within(rows[0]).getByText("New")).toBeInTheDocument();

        expect(within(rows[1]).getByText("Test")).toBeInTheDocument();

        expect(within(rows[2]).getByText("active → triggered")).toBeInTheDocument();

        expect(
            within(rows[3]).getByRole("link", { name: ALERT_FILING.id }),
        ).toHaveAttribute("href", `/alerts/${ALERT_FILING.id}`);

        fireEvent.click(within(rows[3]).getByRole("button", { expanded: false }));

        expect(within(rows[3]).getByText(/Payload/)).toBeInTheDocument();

        expect(rows[3].querySelector("[data-slot=json-tree]")).not.toBeNull();

        expect(screen.getByText("All 4 events, newest first.")).toBeInTheDocument();
    });

    it("an opened event that is not in the log yet says so and can be asked again", () => {
        const onRetry = vi.fn();

        render(
            <SingleEventView
                error={
                    new ApiRequestError(404, {
                        error: "not_found",
                        message: "No event evt_x",
                    })
                }
                event={null}
                isLoading={false}
                onClose={vi.fn()}
                onRetry={onRetry}
            />,
        );

        expect(screen.getByText(/not in the log yet/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Try again" }));

        expect(onRetry).toHaveBeenCalled();
    });

    it("an opened event shows its payload at once", () => {
        const { container } = render(
            <SingleEventView
                error={null}
                event={EVENT_TEST}
                isLoading={false}
                onClose={vi.fn()}
                onRetry={vi.fn()}
            />,
        );

        expect(
            container.querySelector(
                `[data-event-id="${EVENT_TEST.id}"] [data-slot=json-tree]`,
            ),
        ).not.toBeNull();
    });

    it("Live: mode, the skipped-events note with a reload, the stream's notes, ignored frames", () => {
        const onReload = vi.fn();

        render(
            <LiveStatus
                ignored={2}
                mode="retrying"
                note="after: no event evt_1"
                onReload={onReload}
                truncatedAt="evt_77"
            />,
        );

        expect(screen.getByText("Reconnecting…")).toBeInTheDocument();

        expect(screen.getByText("Some events were skipped")).toBeInTheDocument();

        expect(screen.getByText("2 unknown frames ignored")).toBeInTheDocument();

        expect(
            screen.getByText("Stream note: after: no event evt_1"),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Reload the list" }));

        expect(onReload).toHaveBeenCalled();
    });
});

describe("/alerts/$id (one alert)", () => {
    it("the stored condition and trigger by the field map's labels; delivery and references", () => {
        render(
            <AlertDetailView
                alert={ALERT_PRICE}
                busy={false}
                onAction={vi.fn()}
                onEdit={vi.fn()}
            />,
        );

        for (const [label, value] of [
            ["Operator", "crosses above"],
            ["Price", "200"],
            ["Cooldown (seconds)", "3600"],
            ["Re-arm", "cross back"],
            ["Mode", "every time"],
            ["Asset class", "us stock"],
        ]) {
            expect(screen.getByText(label).nextSibling).toHaveTextContent(value);
        }

        expect(screen.getByText("Expires at").nextSibling?.textContent).toMatch(
            /2026/,
        );

        expect(screen.getByText("Webhooks").nextSibling).toHaveTextContent(
            "Feed only",
        );
    });

    it("a list reads one entry per comma, enum values in words (UI walk F109): two keywords never read as one phrase", () => {
        render(
            <AlertDetailView
                alert={ALERT_NEWS_KEYWORD}
                busy={false}
                onAction={vi.fn()}
                onEdit={vi.fn()}
            />,
        );

        expect(screen.getByText("Keywords").nextSibling).toHaveTextContent(
            /^supply chain, recall$/,
        );

        expect(screen.getByText("Symbols").nextSibling).toHaveTextContent(
            /^AAPL, MSFT, NVDA, TSLA$/,
        );

        cleanup();

        render(
            <AlertDetailView
                alert={ALERT_EARNINGS_CALL}
                busy={false}
                onAction={vi.fn()}
                onEdit={vi.fn()}
            />,
        );

        expect(screen.getByText("Earnings calls").nextSibling).toHaveTextContent(
            /^started, transcript ready$/,
        );
    });

    it("an active alert short of history explains the wait with both counts", () => {
        render(<AlertDetailView alert={ALERT_HELD_ZONE} busy={false} onAction={vi.fn()} onEdit={vi.fn()} />);

        const notice = screen.getByRole("status");

        expect(notice).toHaveTextContent("Not evaluated yet: 20 of 96 bars of history");

        expect(notice).toHaveTextContent("The alert starts by itself once the bars exist.");

        expect(notice).toHaveAttribute("data-tone", "warn");

        expect(screen.getByText("Active")).toBeInTheDocument();

        expect(screen.getByText("Waiting for history")).toBeInTheDocument();

        expect(screen.getByText("History needed").nextSibling).toHaveTextContent("96 bars");

        expect(screen.getByText("History available").nextSibling).toHaveTextContent("20 bars");
    });

    it.each([
        ["a paused alert with an old hold", { ...ALERT_HELD_ZONE, status: "paused" as const }],
        ["an active alert with `hold: null`", { ...ALERT_HELD_ZONE, hold: null }],
    ])("%s shows nothing about history", (_, alert) => {
        render(<AlertDetailView alert={alert} busy={false} onAction={vi.fn()} onEdit={vi.fn()} />);

        expect(screen.queryByRole("status")).not.toBeInTheDocument();

        expect(screen.queryByText(/history (needed|available)|waiting for history|not evaluated/iu)).not.toBeInTheDocument();
    });

    it("the actions follow the status: pause an active alert, resume a triggered one; Duplicate opens the form pre-filled", () => {
        const onAction = vi.fn();

        const { unmount } = render(
            <AlertDetailView
                alert={ALERT_FILING}
                busy={false}
                onAction={onAction}
                onEdit={vi.fn()}
            />,
        );

        const actions = screen.getByTestId("alert-actions");

        expect(
            within(actions).queryByRole("button", { name: "Resume" }),
        ).toBeNull();

        fireEvent.click(within(actions).getByRole("button", { name: "Pause" }));

        expect(onAction).toHaveBeenCalledWith("pause");

        expect(
            within(actions).getByRole("link", { name: "Duplicate" }),
        ).toHaveAttribute("href", `/alerts/new?from=${ALERT_FILING.id}`);

        unmount();

        render(
            <AlertDetailView
                alert={ALERT_DIVIDEND}
                busy={false}
                onAction={vi.fn()}
                onEdit={vi.fn()}
            />,
        );

        expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    });

    it("a disabled indicator alert: its reason on the badge, its template as stored", () => {
        render(
            <AlertDetailView
                alert={ALERT_INDICATOR}
                busy={false}
                onAction={vi.fn()}
                onEdit={vi.fn()}
            />,
        );

        expect(
            screen.getByLabelText(
                "Status Disabled: Its script aborted on 3 bars in a row.",
            ),
        ).toBeInTheDocument();

        expect(screen.getByText("Template").nextSibling).toHaveTextContent(
            "rsi-cross",
        );
    });
});

describe("plan gate", () => {
    it("the area shows when the key's families hold Alerts (or while unknown)", () => {
        expect(plansAlerts({ allowed_families: ["Companies", "Alerts"] })).toBe(
            true,
        );

        expect(plansAlerts({ allowed_families: ["Companies"] })).toBe(false);

        expect(plansAlerts(null)).toBe(true);
    });
});
