import * as React from "react";
import { ResponsiveContainer } from "recharts";

// Shared recharts styling (earnings-call price charts): recessive grid, muted ticks, theme-aware tooltip.
export const CHART_MARGIN = { bottom: 4, left: 4, right: 16, top: 8 };

export const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };

export const GRID_STROKE = "var(--border)";

export const LINE_CURSOR = { stroke: "var(--muted-foreground)" };

export const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    color: "var(--popover-foreground)",
    fontSize: 12,
};

type ChartFrameProps = {
    children: React.ReactElement;
    controls?: React.ReactNode;
    description?: React.ReactNode;
    height?: number;
    title: React.ReactNode;
};

export function ChartFrame({ children, controls, description, height = 240, title }: ChartFrameProps) {
    return (
        <figure className="space-y-2">
            <figcaption className="space-y-0.5">
                <div className="text-sm font-medium">{title}</div>
                {description && <div className="text-muted-foreground text-xs">{description}</div>}
            </figcaption>
            {controls && <div className="flex flex-wrap items-center justify-end gap-2">{controls}</div>}
            <div style={{ height }}>
                {/* A non-zero first size: recharts' default (-1 × -1) warns on every mount before it measures (UI walk F010). */}
                <ResponsiveContainer height="100%" initialDimension={{ height, width: 1 }} width="100%">
                    {children}
                </ResponsiveContainer>
            </div>
        </figure>
    );
}
