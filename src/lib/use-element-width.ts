import * as React from "react";

/**
 * The content width of an element, kept current by a `ResizeObserver` (modelled on the inline use in
 * `components/ui/data-table.tsx`). Returns a callback ref and the width in CSS pixels (0 until measured, and where
 * `ResizeObserver` is missing: the server render, old test environments).
 */
export function useElementWidth<TElement extends HTMLElement>(): [(element: null | TElement) => void, number] {
    const [element, setElement] = React.useState<null | TElement>(null);

    const [width, setWidth] = React.useState(0);

    React.useEffect(() => {
        if (!element) return;

        const measure = () => setWidth(Math.round(element.getBoundingClientRect().width));

        measure();

        if (typeof ResizeObserver === "undefined") return;

        const observer = new ResizeObserver(measure);

        observer.observe(element);

        return () => observer.disconnect();
    }, [element]);

    return [setElement, width];
}
