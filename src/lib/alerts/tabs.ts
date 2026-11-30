/** Alert sections use separate tabs for webhook management and payload documentation. */
export type AlertsTab = { label: string; to: "/alerts" | "/alerts/events" | "/alerts/scripts" | "/alerts/users" | "/alerts/webhooks" | "/alerts/webhooks/reference" };

export const ALERTS_TABS: ReadonlyArray<AlertsTab> = [
    { label: "Alerts", to: "/alerts" },
    { label: "Events", to: "/alerts/events" },
    { label: "Webhooks", to: "/alerts/webhooks" },
    { label: "Users", to: "/alerts/users" },
    { label: "Scripts", to: "/alerts/scripts" },
    { label: "Webhook docs", to: "/alerts/webhooks/reference" },
];
