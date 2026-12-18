/** Local schema references belong to the pinned bundle; never load sibling sources or remote definitions. */
function resolveSchema(spec, schema) {
    if (!schema) throw new Error("Missing alert schema");

    return schema.$ref ? resolveSchema(spec, spec.components.schemas[schema.$ref.split("/").at(-1)]) : schema;
}

function fieldKind(raw, field, item) {
    if (raw.$ref || field.type === "object" || !field.type) return "json";

    if (field.type === "array") {
        if (item?.type === "string") return item.enum ? "enum-list" : "string-list";

        return item?.type === "integer" ? "int-list" : "json";
    }

    if (field.enum) return "enum";

    return field.format === "date-time" ? "datetime" : field.type;
}

function schemaFields(spec, raw) {
    const schema = resolveSchema(spec, raw);

    return Object.entries(schema.properties ?? {}).map(([name, rawField]) => {
        const field = resolveSchema(spec, rawField);

        const item = field.items ? resolveSchema(spec, field.items) : null;

        const bounds = item ?? field;

        return {
            name, kind: fieldKind(rawField, field, item), required: (schema.required ?? []).includes(name),
            description: field.description ?? "",
            ...(field.enum || item?.enum ? { enum: field.enum ?? item.enum } : {}),
            ...(bounds.minimum !== undefined ? { min: bounds.minimum } : {}),
            ...(bounds.maximum !== undefined ? { max: bounds.maximum } : {}),
            ...(field.maxItems !== undefined ? { maxItems: field.maxItems } : {}),
            ...(rawField.$ref || rawField.allOf?.[0]?.$ref ? { ref: rawField.$ref ?? rawField.allOf[0].$ref } : {}),
        };
    });
}

/** Zod consumes JSON Schema: normalize OpenAPI 3.0 nullable/exclusive bounds and inline local references. */
function jsonSchema(spec, raw) {
    const schema = resolveSchema(spec, raw);

    const result = { ...schema };

    delete result.example;
    delete result.discriminator;
    delete result.nullable;

    for (const key of ["properties", "$defs"]) {
        if (schema[key]) result[key] = Object.fromEntries(Object.entries(schema[key]).map(([name, value]) => [name, jsonSchema(spec, value)]));
    }

    if (schema.items) result.items = jsonSchema(spec, schema.items);

    if (typeof schema.additionalProperties === "object") result.additionalProperties = jsonSchema(spec, schema.additionalProperties);

    for (const key of ["oneOf", "anyOf", "allOf"]) {
        if (schema[key]) result[key] = schema[key].map(value => jsonSchema(spec, value));
    }

    for (const [exclusive, bound] of [["exclusiveMinimum", "minimum"], ["exclusiveMaximum", "maximum"]]) {
        if (schema[exclusive] === true) {
            result[exclusive] = schema[bound];

            delete result[bound];
        }
        else if (schema[exclusive] === false) delete result[exclusive];
    }

    return schema.nullable ? { anyOf: [result, { type: "null" }] } : result;
}

const lookups = {
    indicator: "/v1/catalog/indicators",
    issuer: "/v1/alert-subjects:resolve",
    manager: "/v1/holders",
    politician: "/v1/politicians",
    reporting_owner: "/v1/insider-trades",
    script_version: "/v1/scripts",
};

const catalogs = {
    "alert-templates": "/v1/alert-templates",
    "dividend-types": "/v1/catalog/dividend-types",
    "form-8k-items": "/v1/catalog/form-8k-items",
    "form4-transaction-codes": "/v1/catalog/form4-transaction-codes",
    "halt-reasons": "/v1/catalog/halt-reasons",
    "macro-series": "/v1/macro/series",
    "metrics": "/v1/catalog/metrics",
    "news-kinds": "/v1/catalog/news-kinds",
};

const numericUnits = new Set([
    "%", "USD", "bars", "days", "mentions", "minutes", "minutes after midnight", "price", "shares",
    "the metric's unit", "the other operand's unit", "the series field's unit (GET /v1/macro/series)",
    "version", "weekday (0 = Sunday)", "×",
]);

function schemaBranches(schema) {
    return [schema, ...["oneOf", "anyOf", "allOf"].flatMap(key => (schema[key] ?? []).flatMap(schemaBranches))];
}

/** Walk exactly the statically named condition fields, including finite unions and array members. */
function conditionPaths(schema, prefix = "", paths = new Map()) {
    for (const branch of schemaBranches(schema)) {
        for (const [name, field] of Object.entries(branch.properties ?? {})) {
            const path = prefix ? `${prefix}.${name}` : name;

            paths.set(path, [...(paths.get(path) ?? []), field]);
            conditionPaths(field, path, paths);
        }

        if (branch.items) conditionPaths(branch.items, `${prefix}[]`, paths);
    }

    return paths;
}

function onlyKeys(value, ...keys) {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function matchesEndpoint(source, key, endpoints, spec) {
    return onlyKeys(source, key, "endpoint") && typeof source[key] === "string" && Object.hasOwn(endpoints, source[key])
        && source.endpoint === endpoints[source[key]] && Object.hasOwn(spec.paths, source.endpoint);
}

function matchesKnownSource(source) {
    return onlyKeys(source, "known", "free") && source.free === true && (source.known === "iana"
        || (Array.isArray(source.known) && source.known.length > 0 && source.known.every(choice => onlyKeys(choice, "value", "label")
            && typeof choice.value === "string" && choice.value.trim() && typeof choice.label === "string" && choice.label.trim())
        && new Set(source.known.map(choice => choice.value)).size === source.known.length));
}

function validFieldSource(spec, kind, source, fields) {
    const branches = fields.flatMap(schemaBranches);

    const values = branches.flatMap(branch => branch.items ? schemaBranches(branch.items) : branch);

    const hasType = (...types) => values.some(value => types.includes(value.type));

    switch (kind) {
        case "boolean": return source === null && hasType("boolean");
        case "number": return source === null && (hasType("integer", "number")
            || values.some(value => value.type === "string" && value.pattern === "^-?\\d+(\\.\\d+)?$"));
        case "open": return source === null && hasType("string");
        case "structure": return source === null && branches.some(branch => branch.type === "object" || branch.type === "array");
        case "catalog": return hasType("string") && matchesEndpoint(source, "catalog", catalogs, spec);
        case "identifier": return hasType("string") && matchesEndpoint(source, "lookup", lookups, spec);
        case "subject": return hasType("string") && matchesEndpoint(source, "lookup", { issuer: lookups.issuer }, spec);
        case "open+known": return hasType("string") && matchesKnownSource(source);
        case "closed": {
            const declared = new Set(values.flatMap(value => value.enum ?? []));

            return onlyKeys(source, "enum") && Array.isArray(source.enum) && declared.size > 0
                && source.enum.length === declared.size && new Set(source.enum).size === declared.size
                && source.enum.every(value => declared.has(value));
        }
        default: return false;
    }
}

function manifestHints(spec, manifest, alerts) {
    if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.fields)) {
        throw new Error("Unsupported alert-field-manifest.json schema; adopt the manifest from the matching Data API reference bundle");
    }

    const paths = new Map(Object.entries(alerts).map(([type, alert]) => [type, conditionPaths(alert.requestSchema.properties.condition)]));

    const hints = new Map([...paths.keys()].map(type => [type, new Map()]));

    for (const entry of manifest.fields) {
        const { type, path, kind, source, unit } = entry ?? {};

        const fields = paths.get(type)?.get(path);

        const fieldsByType = hints.get(type);

        if (!fields || !fieldsByType) throw new Error(`Unknown alert field mapping ${type}.${path} in alert-field-manifest.json`);
        if (fieldsByType.has(path)) throw new Error(`Duplicate alert field mapping ${type}.${path} in alert-field-manifest.json`);
        if (!validFieldSource(spec, kind, source, fields)) throw new Error(`Unsupported vocabulary or source for ${type}.${path} (${kind}) in alert-field-manifest.json`);
        if (kind === "number" ? !numericUnits.has(unit) : unit !== null) throw new Error(`Unsupported unit for ${type}.${path} (${unit}) in alert-field-manifest.json`);

        fieldsByType.set(path, { vocabulary: kind, source, unit });
    }

    for (const [type, fields] of paths) {
        for (const path of fields.keys()) {
            if (!hints.get(type).has(path)) throw new Error(`Missing alert field mapping ${type}.${path}: adopt alert-field-manifest.json from the same API reference bundle`);
        }
    }

    return hints;
}

/** Discriminated schemas own shape and validation; the producer manifest supplies separate presentation facts. */
export function alertTypeFields(spec, manifest) {
    const create = resolveSchema(spec, spec.paths["/v1/alerts"].post.requestBody.content["application/json"].schema);

    const fired = resolveSchema(spec, spec.components.schemas.AlertFiredData);

    if (create.discriminator?.propertyName !== "type" || fired.discriminator?.propertyName !== "alert_type") throw new Error("Alert discriminators changed");

    const alerts = Object.fromEntries(Object.entries(create.discriminator.mapping).map(([type, ref]) => {
        const request = resolveSchema(spec, { $ref: ref });

        const payload = resolveSchema(spec, { $ref: fired.discriminator.mapping[type] });

        const reason = resolveSchema(spec, payload.properties.reason);

        if (request.properties.type.enum?.[0] !== type || !request.example) throw new Error(`Missing ${type} request example or discriminator`);

        return [type, {
            condition: schemaFields(spec, request.properties.condition),
            trigger: schemaFields(spec, request.properties.trigger),
            firedDetails: schemaFields(spec, reason.properties.details),
            example: request.example,
            firedExample: payload.example,
            requestSchema: jsonSchema(spec, request),
        }];
    }));

    const hints = manifestHints(spec, manifest, alerts);

    return Object.fromEntries(Object.entries(alerts).map(([type, alert]) => [type, {
        ...alert, fieldHints: Object.fromEntries(hints.get(type)),
    }]));
}
