// @vitest-environment jsdom
import type { ReactNode } from "react";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MetricChartDialog } from "./metric-chart-dialog";

const mocks = vi.hoisted(() => ({ line: vi.fn(), points: vi.fn() }));

vi.mock("recharts", () => ({
    Bar: () => null,
    BarChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    Line: (props: { connectNulls: boolean }) => {
        mocks.line(props);

        return null;
    },
    LineChart: ({ children, data }: { children: ReactNode; data: unknown }) => {
        mocks.points(data);

        return <div>{children}</div>;
    },
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    Tooltip: () => null,
    XAxis: () => null,
    YAxis: () => null,
}));

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

describe("scoped metric chart gaps", () => {
    it.each([false, true])("passes connectNulls=%s without replacing a missing point with zero", (connectNulls) => {
        render(<MetricChartDialog connectNulls={connectNulls} data={[{ period: "2025", value: 0.1 }, { period: "2024", value: undefined }, { period: "2023", value: -0.1 }]} metricLabel="CAGR" onOpenChange={() => undefined} open />);

        fireEvent.click(screen.getByRole("button", { name: "Line" }));

        expect(mocks.line.mock.lastCall?.[0]).toMatchObject({ connectNulls });

        expect(mocks.points.mock.lastCall?.[0]).toEqual([{ period: "2023", value: -0.1 }, { period: "2024", value: null }, { period: "2025", value: 0.1 }]);
    });
});
