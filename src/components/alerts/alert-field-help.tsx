import type { ReactNode } from "react";

import { Popover } from "@base-ui/react/popover";
import { InfoIcon } from "lucide-react";

const EMPHASIS = /\*\*([^*\n]+)\*\*/gu;

const EMPHASIS_WITH_MARKERS = /(\*\*[^*\n]+\*\*)/gu;

export const plainAlertHelp = (text: ReactNode): ReactNode =>
    typeof text === "string" ? text.replace(EMPHASIS, "$1") : text;

export function AlertFieldHelp({ children, label }: { children: ReactNode; label: string }) {
    const accessibleLabel = `About ${label}`;

    return (
        <Popover.Root>
            <Popover.Trigger
                aria-label={accessibleLabel}
                className="text-muted-foreground group/info inline-flex size-5 shrink-0 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-ring max-sm:size-7"
                type="button"
            >
                <InfoIcon aria-hidden className="size-3.5 opacity-50 transition-opacity group-hover/info:opacity-100 group-focus-visible/info:opacity-100 group-data-[popup-open]/info:opacity-100" />
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Positioner className="z-50" sideOffset={6}>
                    <Popover.Popup
                        aria-label={accessibleLabel}
                        className="bg-popover text-popover-foreground flex max-w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 rounded-lg border p-3 text-sm leading-relaxed shadow-md"
                    >
                        {typeof children === "string"
                            ? children.split("\n\n").map(paragraph => (
                                    <p className="whitespace-pre-line" key={paragraph}>
                                        {paragraph.split(EMPHASIS_WITH_MARKERS).map((text, index) =>
                                            index % 2 === 0 ? text : <strong key={index}>{text.slice(2, -2)}</strong>,
                                        )}
                                    </p>
                                ))
                            : children}
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    );
}
