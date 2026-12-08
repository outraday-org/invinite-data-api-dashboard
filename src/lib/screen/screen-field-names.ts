import reference from "./reference/screen-field-names.json";

const namesByField = new Map<string, string>();

const namesByMetric = new Map<string, string>();

for (const { baseName, key, metricId, name } of reference.fields) {
    namesByField.set(key, name);

    if (metricId !== null) namesByMetric.set(metricId, baseName);
}

export function knownScreenFieldName(id: string): string | undefined {
    return namesByField.get(id);
}

export function screenFieldName(id: string): string {
    return knownScreenFieldName(id) ?? id;
}

export function knownMetricName(id: string): string | undefined {
    return namesByMetric.get(id);
}
