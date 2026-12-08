import { knownMetricName } from "@/lib/screen/screen-field-names";
import { formatMetricId } from "@/lib/utils";

/** An exact producer name for a derived financial label, with the existing formatter for unknown IDs. */
export function financialMetricLabel(metricId: string): string {
    return knownMetricName(metricId) ?? formatMetricId(metricId);
}
