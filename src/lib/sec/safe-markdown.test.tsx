// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SafeMarkdown } from "@/components/sec/safe-markdown";
import { parseSafeMarkdown, safeLinkHref } from "@/lib/sec/safe-markdown";

afterEach(cleanup);

describe("SafeMarkdown", () => {
    it("renders GFM pipe tables with headers, alignments and rows", () => {
        const md = [
            "## Debt maturities",
            "",
            "| Year | Principal ($M) | Rate |",
            "| :--- | ---: | :---: |",
            "| 2027 | 1,250.00 | 4.50% |",
            "| 2028 | 2,000.00 | 5.25% |",
        ].join("\n");

        render(<SafeMarkdown text={md} />);

        expect(screen.getByText("Debt maturities")).toBeInTheDocument();

        const table = screen.getByRole("table");

        expect(table).toBeInTheDocument();

        expect(screen.getByRole("columnheader", { name: "Principal ($M)" })).toHaveClass("text-right");

        expect(screen.getByRole("columnheader", { name: "Rate" })).toHaveClass("text-center");

        expect(screen.getByRole("cell", { name: "1,250.00" })).toBeInTheDocument();

        expect(screen.getByRole("cell", { name: "5.25%" })).toBeInTheDocument();
    });

    it("strips raw HTML, blocks remote images and neutralizes unsafe link schemes", () => {
        const unsafe = [
            "<script>window.__pwned = true;</script>",
            "<iframe src=\"https://evil.example/embed\"></iframe>",
            "<img src=\"https://evil.example/pixel.png\" onerror=\"alert(1)\" />",
            "![Remote chart](https://evil.example/chart.png)",
            "[Bad JS](javascript:alert(1))",
            "[Bad Data](data:text/html,<script>alert(1)</script>)",
            "[Bad VB](vbscript:msgbox(1))",
            "[Proto relative](//evil.example/x)",
            "[Good SEC](https://www.sec.gov/edgar)",
            "Normal text with <b>stripped tag</b> and a < b comparison.",
        ].join("\n\n");

        const { container } = render(<SafeMarkdown text={unsafe} />);

        expect(container.querySelector("script")).toBeNull();

        expect(container.querySelector("iframe")).toBeNull();

        expect(container.querySelector("img")).toBeNull();

        expect(screen.queryByText(/window\.__pwned/)).toBeNull();

        // Remote image alt text survives as plain text, never an <img>.
        expect(screen.getByText("Remote chart")).toBeInTheDocument();

        // Unsafe links degrade to plain text without <a>.
        expect(screen.queryByRole("link", { name: "Bad JS" })).toBeNull();

        expect(screen.getByText("Bad JS")).toBeInTheDocument();

        expect(screen.queryByRole("link", { name: "Bad Data" })).toBeNull();

        expect(screen.queryByRole("link", { name: "Bad VB" })).toBeNull();

        expect(screen.queryByRole("link", { name: "Proto relative" })).toBeNull();

        // Safe https link renders with noopener noreferrer.
        const goodLink = screen.getByRole("link", { name: "Good SEC" });

        expect(goodLink).toHaveAttribute("href", "https://www.sec.gov/edgar");

        expect(goodLink).toHaveAttribute("rel", "noopener noreferrer");

        expect(goodLink).toHaveAttribute("target", "_blank");

        expect(screen.getByText(/Normal text with stripped tag and a < b comparison\./)).toBeInTheDocument();
    });

    it("collapses long notes behind Show all / Show less", () => {
        const longNote = `Opening paragraph. ${"Detailed lease maturity schedule text. ".repeat(20)}TAIL_MARKER`;

        render(<SafeMarkdown previewChars={100} text={longNote} />);

        expect(screen.queryByText(/TAIL_MARKER/)).toBeNull();

        const toggle = screen.getByRole("button", { name: "Show all" });

        expect(toggle).toHaveAttribute("aria-expanded", "false");

        fireEvent.click(toggle);

        expect(screen.getByText(/TAIL_MARKER/)).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
    });

    it("safeLinkHref validates protocols strictly", () => {
        expect(safeLinkHref("https://data.invinite.com/docs")).toBe("https://data.invinite.com/docs");

        expect(safeLinkHref("http://example.com/a")).toBe("http://example.com/a");

        expect(safeLinkHref("javascript:alert(1)")).toBeNull();

        expect(safeLinkHref("data:text/plain;base64,SGk=")).toBeNull();

        expect(safeLinkHref("//evil.example/a")).toBeNull();

        expect(safeLinkHref("/relative/path")).toBeNull();

        expect(parseSafeMarkdown("- item 1\n- item 2")[0]).toMatchObject({ ordered: false, type: "list" });
    });
});
