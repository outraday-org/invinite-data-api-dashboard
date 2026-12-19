import * as React from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import type { V2ParticipantsResponse, V2PriceAttributionResponse, V2PriceUtteranceRef } from "@/lib/api/types";

import {
    AXIS_TICK,
    CHART_MARGIN,
    ChartFrame,
    GRID_STROKE,
    LINE_CURSOR,
    TOOLTIP_CONTENT_STYLE,
} from "@/components/charts/chart-parts";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatGrid } from "@/components/ui/stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useV2Participants, useV2PriceAttribution } from "@/lib/api/queries";
import { formatDecimal, formatSigned } from "@/lib/earnings/labels";
import { speakerName } from "@/lib/earnings/transcript";

import type { CallTabProps } from "../call-tabs";

import { useLiveCall } from "../audio-context";
import { MediaState, Notice } from "../media-state";
import { SeekButton } from "../seek-button";

/** The tab's lead text (the API's caveat): coincidence in time, never cause. */
export const PRICE_ATTRIBUTION_CAVEAT
    = "Minute-level price moves aligned to what was being said at the time. This is temporal coincidence, not attribution of cause; pre-market and after-hours bars are sparse.";

export const PRICE_ATTRIBUTION_UNAVAILABLE = "Price moves are not available for this call yet";

/** While the call runs the minute rows arrive as each minute closes; the post-call run replaces them. */
export const PRICE_ATTRIBUTION_LIVE_BANNER = "Live — minute rows so far, not settled; the post-call run replaces them";

type AnchorKind = NonNullable<V2PriceAttributionResponse["anchor_kind"]>;
type LagKind = NonNullable<V2PriceAttributionResponse["lag_kind"]>;
type MarketSession = NonNullable<V2PriceAttributionResponse["session"]>;

const ANCHOR_KIND_LABELS: Record<AnchorKind, string> = {
    scheduled: "Scheduled start",
    started_at: "First spoken word",
    t0_wallclock: "Capture clock",
};

const LAG_KIND_LABELS: Record<LagKind, string> = {
    dialin_offset: "dial-in offset",
    none: "no correction",
    playlist: "stream playlist",
};

const MARKET_SESSION_LABELS: Record<MarketSession, string> = {
    post: "After hours",
    pre: "Pre-market",
    regular: "Regular session",
};

const minuteFormat = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
});

/** A bucket's minute in the viewer's time zone ("4:31 PM"). */
function formatMinute(iso: string) {
    return minuteFormat.format(new Date(iso));
}

/** A signed return in basis points ("+12.5 bps"); null → "—". */
function formatBps(value: null | number) {
    const signed = formatSigned(value, 1);

    return signed === null ? "—" : `${signed} bps`;
}

function formatLag(data: V2PriceAttributionResponse) {
    if (data.anchor_lag_ms === null) return "—";

    const seconds = `${formatDecimal(data.anchor_lag_ms / 1000, 1)} s`;

    return data.lag_kind ? `${seconds} (${LAG_KIND_LABELS[data.lag_kind]})` : seconds;
}

/** The anchor / session summary exists only once the post-call run wrote it (null while live). */
function hasSummary(data: V2PriceAttributionResponse) {
    return [data.anchor_kind, data.anchor_lag_ms, data.lag_kind, data.session, data.end_of_window_return_bps].some(value => value !== null);
}

function AnchorFacts({ data }: { data: V2PriceAttributionResponse }) {
    const facts: Array<{ label: string; value: string }> = [
        { label: "Anchor", value: data.anchor_kind ? ANCHOR_KIND_LABELS[data.anchor_kind] : "—" },
        { label: "Lag", value: formatLag(data) },
        {
            label: "Uncertainty",
            value: data.anchor_uncertainty_s === null ? "—" : `± ${formatDecimal(data.anchor_uncertainty_s, 1)} s`,
        },
        { label: "Session", value: data.session ? MARKET_SESSION_LABELS[data.session] : "—" },
        { label: "Minute bars", value: data.bar_count.toLocaleString("en-US") },
        { label: "End of window", value: formatBps(data.end_of_window_return_bps) },
    ];

    return (
        <StatGrid>
            {facts.map(fact => <Stat key={fact.label} label={fact.label} value={fact.value} />)}
        </StatGrid>
    );
}

/** The call's speakers by transcript label (`/v1/participants?event=`): an utterance names its speaker, not "spk00". */
const SpeakerNamesContext = React.createContext<ReadonlyMap<string, string>>(new Map());

/** `speaker_label` → name of the event's participants (unnamed ones left out). */
export function speakerNamesOf(participants: null | undefined | V2ParticipantsResponse): ReadonlyMap<string, string> {
    return new Map((participants?.data ?? []).flatMap(participant => (participant.name ? [[participant.speaker_label, participant.name] as const] : [])));
}

/** The participant's name, else "Speaker <label>" (an unnamed or unknown label): the transcript's `speakerName` rule. */
export const utteranceSpeaker = (label: string, names: ReadonlyMap<string, string>) => speakerName({ name: names.get(label) ?? null, speaker_label: label });

/** Character threshold above which a minute's spoken words fold behind a Show more / Show less toggle (FU3304b). */
export const UTTERANCE_FOLD_CHARS = 240;

function foldUtteranceText(text: string): string {
    const slice = text.slice(0, UTTERANCE_FOLD_CHARS);

    const lastSpace = slice.lastIndexOf(" ");

    const cutoff = lastSpace >= Math.floor(UTTERANCE_FOLD_CHARS * 0.6) ? lastSpace : UTTERANCE_FOLD_CHARS;

    return `${slice.slice(0, cutoff).trimEnd()}…`;
}

function UtteranceText({ text }: { text: string }) {
    const [expanded, setExpanded] = React.useState(false);

    if (text.length <= UTTERANCE_FOLD_CHARS) return <span>{text}</span>;

    return (
        <span className="inline">
            <span className={expanded ? undefined : "line-clamp-3 inline"}>{expanded ? text : foldUtteranceText(text)}</span>
            {" "}
            <button
                aria-expanded={expanded}
                className="text-primary text-xs font-medium underline-offset-4 hover:underline"
                onClick={() => setExpanded(current => !current)}
                type="button"
            >
                {expanded ? "Show less" : "Show more"}
            </button>
        </span>
    );
}

function UtteranceRefs({ refs }: { refs: Array<V2PriceUtteranceRef> }) {
    const names = React.useContext(SpeakerNamesContext);

    if (refs.length === 0) return <span className="text-muted-foreground">—</span>;

    return (
        <ul className="flex flex-col gap-1">
            {refs.map((ref, index) => (
                <li className="flex flex-wrap items-baseline gap-x-2" key={`${index}:${ref.start_ms}:${ref.speaker_label}`}>
                    <SeekButton startMs={ref.start_ms} />
                    <span className="text-muted-foreground">{utteranceSpeaker(ref.speaker_label, names)}</span>
                    <UtteranceText text={ref.text} />
                </li>
            ))}
        </ul>
    );
}

function TopMinutes({ data }: { data: V2PriceAttributionResponse }) {
    if (data.top_minutes.length === 0) return null;

    return (
        <Section title="Largest minute moves">
            {/* Hairlines between the minutes, no box per minute (ui-redesign task 10). */}
            <ol className="flex flex-col divide-y">
                {data.top_minutes.map(minute => (
                    <li className="py-3 first:pt-0" key={minute.bucket}>
                        <div className="mb-1 flex items-baseline gap-3">
                            <span className="font-medium tabular-nums">{formatMinute(minute.bucket)}</span>
                            <span className="tabular-nums">{formatBps(minute.return_bps)}</span>
                        </div>
                        <UtteranceRefs refs={minute.utterance_refs} />
                    </li>
                ))}
            </ol>
        </Section>
    );
}

function CumulativeChart({ data }: { data: V2PriceAttributionResponse }) {
    const rows = data.buckets.map(bucket => ({
        cumulative: bucket.cumulative_return_bps,
        minute: formatMinute(bucket.bucket),
    }));

    return (
        <ChartFrame description="Cumulative return since the call started, your time zone" title="Cumulative return (bps)">
            <LineChart data={rows} margin={CHART_MARGIN}>
                <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                <XAxis axisLine={{ stroke: GRID_STROKE }} dataKey="minute" minTickGap={24} tick={AXIS_TICK} tickLine={false} />
                <YAxis axisLine={false} tick={AXIS_TICK} tickFormatter={(value: number) => formatSigned(value, 0) ?? ""} tickLine={false} width={56} />
                <ReferenceLine stroke={GRID_STROKE} y={0} />
                <Tooltip
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    cursor={LINE_CURSOR}
                    formatter={value => (typeof value === "number" ? formatBps(value) : "—")}
                />
                <Line
                    connectNulls
                    dataKey="cumulative"
                    dot={false}
                    isAnimationActive={false}
                    name="Cumulative return"
                    stroke="var(--color-chart-1)"
                    strokeWidth={2}
                    type="monotone"
                />
            </LineChart>
        </ChartFrame>
    );
}

function BucketTable({ data }: { data: V2PriceAttributionResponse }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Minute (ET)</TableHead>
                    <TableHead>Return</TableHead>
                    <TableHead>Cumulative</TableHead>
                    <TableHead>Being said</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {data.buckets.map(bucket => (
                    <TableRow key={bucket.bucket}>
                        <TableCell className="tabular-nums">{formatMinute(bucket.bucket)}</TableCell>
                        <TableCell className="tabular-nums">{formatBps(bucket.return_bps)}</TableCell>
                        <TableCell className="tabular-nums">{formatBps(bucket.cumulative_return_bps)}</TableCell>
                        <TableCell className="whitespace-normal">
                            <UtteranceRefs refs={bucket.utterance_refs} />
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

const NO_NAMES: ReadonlyMap<string, string> = new Map();

export type PriceAttributionViewProps = {
    data: null | V2PriceAttributionResponse;
    error: unknown;
    isLoading: boolean;
    /** `speaker_label` → name (`speakerNamesOf`); without it an utterance reads "Speaker <label>". */
    speakerNames?: ReadonlyMap<string, string>;
};

/**
 * The tab's body: anchor facts, the cumulative-return line, the largest minute moves with what
 * was being said and every minute bucket. Derived returns only — the API sends no
 * price or volume, so none is shown. While the call is live (`live`) a banner says the rows
 * are not settled, and the anchor facts / top minutes wait for the post-call summary.
 */
export function PriceAttributionView({ data, error, isLoading, speakerNames = NO_NAMES }: PriceAttributionViewProps) {
    return (
        <SpeakerNamesContext value={speakerNames}>
            <div className="flex flex-col gap-4">
                <p className="text-muted-foreground">{PRICE_ATTRIBUTION_CAVEAT}</p>

                {error
                    ? <MediaState error={error} notFound={PRICE_ATTRIBUTION_UNAVAILABLE} operationId="getPriceAttribution" title="Failed to load price moves" />
                    : isLoading || !data
                        ? <Skeleton className="h-40 w-full" />
                        : (
                                <>
                                    {data.live && <Notice badge="Live" title={PRICE_ATTRIBUTION_LIVE_BANNER} />}
                                    {hasSummary(data) && <AnchorFacts data={data} />}
                                    {data.buckets.length === 0
                                        ? <Notice title="No minute bars in the call window" />
                                        : (
                                                <>
                                                    <CumulativeChart data={data} />
                                                    <TopMinutes data={data} />
                                                    <BucketTable data={data} />
                                                </>
                                            )}
                                </>
                            )}
            </div>
        </SpeakerNamesContext>
    );
}

/**
 * "Price moves" tab: minute returns of the call window next to the utterances spoken in each
 * minute; refetched every minute while the call may be live.
 */
export function PriceAttributionTab({ eventId }: CallTabProps) {
    const live = useLiveCall();

    const { data, error, isLoading } = useV2PriceAttribution(eventId, { live: live?.isLive === true });

    // The Transcript tab's cached query (same key): asked only once there are utterances to name.
    const participants = useV2Participants(data && data.buckets.length > 0 ? eventId : "");

    const speakerNames = React.useMemo(() => speakerNamesOf(participants.data), [participants.data]);

    return <PriceAttributionView data={data} error={error} isLoading={isLoading} speakerNames={speakerNames} />;
}
