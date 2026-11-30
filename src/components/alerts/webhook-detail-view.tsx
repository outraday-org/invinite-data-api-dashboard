import type * as React from "react";

import type { WebhookAction } from "@/components/alerts/webhooks-list-view";
import type { Webhook } from "@/lib/api/types";

import { DetailRow, MoreActionsMenu } from "@/components/alerts/alert-parts";
import { WebhookStatusBadge } from "@/components/alerts/webhook-parts";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { Stat, StatGrid } from "@/components/ui/stat";
import { digestText, KIND_INFO, PRESET_INFO, rateText, secretHintText, webhookDisabledText } from "@/lib/alerts/webhooks";
import { formatInstant, formatNumber } from "@/lib/format";

/**
 * One webhook (pure; ui-redesign task 13): the title row — the URL, status, id — with its actions (send a test
 * delivery, edit; rotate the secret, disable, delete in the `⋯` menu, each confirmed by the page), a disabled
 * webhook's reason with "Re-enable", a `StatGrid` (kind, preset, rate limit, digest, failures in a row, signing
 * secret's last four characters), its settings (header NAMES only: values are never returned; the rotation window);
 * `children` = the alerts delivering here and the delivery log.
 */
export function WebhookDetailView({ busy, children, onAction, onEdit, webhook }: { busy: boolean; children?: React.ReactNode; webhook: Webhook; onAction: (action: WebhookAction) => void; onEdit: () => void }) {
    const disabled = webhook.status === "disabled";

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-4">
                <PageHeader
                    actions={(
                        <div className="flex flex-wrap items-center gap-2" data-testid="webhook-actions">
                            <Button disabled={busy || disabled} onClick={() => onAction("test")} type="button" variant="outline">Send test delivery…</Button>
                            <Button disabled={busy} onClick={onEdit} type="button" variant="outline">Edit</Button>
                            <MoreActionsMenu
                                actions={[
                                    { disabled: busy, label: "Rotate secret…", onSelect: () => onAction("rotate") },
                                    ...(disabled ? [] : [{ destructive: true, disabled: busy, label: "Disable…", onSelect: () => onAction("disable") }]),
                                    { destructive: true, disabled: busy, label: "Delete…", onSelect: () => onAction("delete") },
                                ]}
                                disabled={busy}
                                label={`More actions for ${webhook.id}`}
                            />
                        </div>
                    )}
                    description={webhook.description ?? undefined}
                    meta={(
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <WebhookStatusBadge disabledReason={webhook.disabled_reason} status={webhook.status} />
                            <span className="inline-flex items-center gap-1 font-mono">
                                {webhook.id}
                                <CopyButton label="Copy the webhook ID" value={webhook.id} />
                            </span>
                        </span>
                    )}
                    title={<span className="break-all">{webhook.url}</span>}
                />
                {disabled && (
                    <Notice action={<Button disabled={busy} onClick={() => onAction("enable")} size="sm" type="button">Re-enable…</Button>} badge="Disabled" title="No deliveries go out to this webhook" tone="warn">
                        <p data-testid="disabled-reason">{webhookDisabledText(webhook.disabled_reason) ?? "Disabled."}</p>
                    </Notice>
                )}
                {!disabled && webhook.consecutive_failures > 0 && (
                    <Notice badge="Failing" title={`${formatNumber(webhook.consecutive_failures)} failed deliveries in a row`} tone="warn">
                        The platform disables a webhook after only failures for 72 hours with at least 10 failed attempts in a row, or at once on a 410 Gone. The log below shows each attempt.
                    </Notice>
                )}
            </div>
            <StatGrid>
                <Stat label="Kind" sub={KIND_INFO[webhook.kind].meaning} value={KIND_INFO[webhook.kind].label} />
                <Stat label="Preset" sub={PRESET_INFO[webhook.preset].meaning} value={PRESET_INFO[webhook.preset].label} />
                <Stat label="Rate limit" value={rateText(webhook.max_events_per_minute)} />
                <Stat label="Digest window" value={digestText(webhook.digest_seconds)} />
                <Stat label="Failures in a row" value={formatNumber(webhook.consecutive_failures)} />
                <Stat label="Signing secret" value={<span className="font-mono">{secretHintText(webhook.secret_hint)}</span>} />
            </StatGrid>
            <Section title="Settings">
                <dl className="flex flex-col">
                    <DetailRow label="Custom headers">{webhook.header_names.length > 0 ? `${webhook.header_names.join(", ")} (values are never shown)` : "None"}</DetailRow>
                    <DetailRow label="Body template">
                        {webhook.body_template
                            ? <pre className="bg-muted/50 max-h-48 overflow-auto rounded-md p-2 font-mono text-xs whitespace-pre-wrap">{webhook.body_template}</pre>
                            : "None"}
                    </DetailRow>
                    {webhook.previous_secret_expires_at && (
                        <DetailRow label="Previous secret">{`Still signs until ${formatInstant(webhook.previous_secret_expires_at)}`}</DetailRow>
                    )}
                    <DetailRow label="Created">{formatInstant(webhook.created_at)}</DetailRow>
                    <DetailRow label="Updated">{formatInstant(webhook.updated_at)}</DetailRow>
                </dl>
            </Section>
            {children}
        </div>
    );
}
