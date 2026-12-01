export interface paths {
    "/v1/alert-subjects:resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Resolve alert subjects
         * @description Get verified instrument and organization identities for an alert selection.
         *
         *     Submit up to 100 exact ticker or CIK inputs. Results follow input order and distinguish found, unknown, ambiguous and unverified identities. People are never returned. Supported identities include US stocks, exchange-traded funds and notes, organization filers, crypto coins and commodities.
         *
         *     Set context.asset_class to disambiguate price instruments; commodities require the explicit commodity class. Otherwise a listed security takes precedence over a same-ticker coin. Listing, own-registrant and coverage metadata follows the same directory and compatibility policy as alert writes.
         *
         *     A failed directory or coverage read returns 503 instead of an unknown or optimistic result. This read creates no alerts.
         */
        post: operations["resolveAlertSubjects"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    headers: {
        /** @description Id of this request (`req_<ulid>`); echoed in every problem body */
        "X-Request-Id": string;
        /** @description Credits this response cost (0 on a 304) */
        "X-Credits-Charged": number;
        /** @description Included credits left in the period */
        "X-Credits-Remaining": number;
        /** @description Requests allowed per second */
        "X-RateLimit-Limit-Second": number;
        /** @description Requests left this second */
        "X-RateLimit-Remaining-Second": number;
        /** @description Requests allowed per minute */
        "X-RateLimit-Limit-Minute": number;
        /** @description Requests left this minute */
        "X-RateLimit-Remaining-Minute": number;
        /** @description Seconds until the minute window resets */
        "X-RateLimit-Reset": number;
        /** @description IETF RateLimit header (limit, remaining, reset) */
        "RateLimit": string;
        /** @description IETF RateLimit-Policy header */
        "RateLimit-Policy": string;
        /** @description Seconds to wait before retrying */
        "Retry-After": number;
    };
    parameters: never;
    pathItems: never;
    requestBodies: never;
    responses: {
        /** @description 400: invalid_parameter / unknown_parameter / cursor_mismatch */
        BadRequest: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description 401: Missing or invalid API key */
        Unauthorized: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description 402: insufficient_credits */
        PaymentRequired: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description 403: plan_required / excluded */
        Forbidden: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description 429: rate_limited */
        TooManyRequests: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                "Retry-After": components["headers"]["Retry-After"];
                "X-RateLimit-Limit-Second": components["headers"]["X-RateLimit-Limit-Second"];
                "X-RateLimit-Remaining-Second": components["headers"]["X-RateLimit-Remaining-Second"];
                "X-RateLimit-Limit-Minute": components["headers"]["X-RateLimit-Limit-Minute"];
                "X-RateLimit-Remaining-Minute": components["headers"]["X-RateLimit-Remaining-Minute"];
                "X-RateLimit-Reset": components["headers"]["X-RateLimit-Reset"];
                "RateLimit": components["headers"]["RateLimit"];
                "RateLimit-Policy": components["headers"]["RateLimit-Policy"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description 500: internal */
        InternalError: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description 503: A dependency is down (an outage, never a data state) */
        ServiceUnavailable: {
            headers: {
                "X-Request-Id": components["headers"]["X-Request-Id"];
                "Retry-After": components["headers"]["Retry-After"];
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    schemas: {
        /** ResolveAlertSubjectsRequest */
        ResolveAlertSubjectsRequest: {
            inputs: Array<components["schemas"]["AlertSubjectIdentifier"]>;
            context: components["schemas"]["AlertSubjectContext"];
        };
        AlertSubjectIdentifier: {
            /** @enum {string} */
            kind: "cik" | "symbol";
            value: string;
        };
        AlertSubjectContext: {
            /** @enum {string} */
            type: "beneficial_ownership" | "dividend" | "earnings_call" | "earnings_call_keyword" | "earnings_results" | "event_countdown" | "filing" | "filing_keyword" | "fundamental_metric" | "halt" | "holder_change" | "indicator" | "insider_sale_notice" | "insider_trade" | "ipo_stage" | "macro" | "news" | "news_keyword" | "price" | "price_move" | "price_reminder" | "script" | "volume_spike";
            event?: string;
            volume_mode?: string;
            /** @enum {string} */
            asset_class?: "commodity" | "crypto" | "stock" | "us_stock";
        };
        AlertSubjectResolution: {
            input: components["schemas"]["AlertSubjectIdentifier"];
            /** @enum {string} */
            status: "ambiguous" | "found" | "unknown" | "unverified";
            subjects: Array<components["schemas"]["AlertSubject"]>;
        };
        AlertSubject: {
            key: string;
            /** @enum {string} */
            kind: "closed_end_fund" | "commodity" | "crypto" | "etf" | "etn" | "filer" | "stock";
            symbol: null | string;
            cik: null | string;
            name: null | string;
            logo_url: null | string;
            exchange: null | string;
            is_active: boolean;
            /** @enum {string} */
            coverage: "covered" | "not_covered" | "unknown";
            own_registrant: boolean;
        };
        /**
         * Problem
         * @description RFC 9457 problem details (R8); every 4xx / 5xx body
         */
        Problem: {
            /**
             * Format: uri
             * @description URI of the problem type: `https://data.invinite.com/docs/errors#<code>`
             * @example https://data.invinite.com/docs/errors#invalid_parameter
             */
            type: string;
            /**
             * @description Short, human-readable summary of the problem type
             * @example Invalid parameter
             */
            title: string;
            /**
             * @description HTTP status code
             * @example 400
             */
            status: number;
            /**
             * @description Explanation of this occurrence
             * @example limit: must be at most 200.
             */
            detail: string;
            /**
             * @description Stable machine-readable code (lower_snake)
             * @example invalid_parameter
             * @enum {string}
             */
            code: "alert_user_limit_reached" | "alert_user_paused" | "conflict" | "cursor_mismatch" | "excluded" | "forbidden" | "idempotency_in_flight" | "insufficient_credits" | "internal" | "invalid_parameter" | "not_covered" | "not_found" | "plan_required" | "rate_limited" | "unauthorized" | "unavailable" | "unknown_parameter";
            /**
             * @description The query parameter the problem is about
             * @example limit
             */
            param?: null | string;
            /** @description Every parameter problem of a 400 (invalid_parameter / unknown_parameter) */
            errors?: Array<{
                /** @description Parameter */
                param: null | string;
                /**
                 * @description Code
                 * @enum {string}
                 */
                code: "conflict" | "cursor_mismatch" | "excluded" | "forbidden" | "idempotency_in_flight" | "insufficient_credits" | "internal" | "invalid_parameter" | "not_covered" | "not_found" | "plan_required" | "rate_limited" | "unauthorized" | "unavailable" | "unknown_parameter";
                /** @description Explanation */
                detail: string;
            }>;
            /**
             * @description What to do next: one imperative sentence ending with a period, surface neutral (no CLI command, no HTTP status number). A per-code default when the operation gives none
             * @example Pass a limit of at most 200, or walk the pages with next_cursor.
             */
            remedy: string;
            /**
             * @description The `X-Request-Id` of this response
             * @example req_01JCX3V7Q9W2N8M4K6T0B5R1YZ
             */
            request_id: string;
            /**
             * Format: uri
             * @description Documentation of the code
             * @example https://data.invinite.com/docs/errors#invalid_parameter
             */
            docs_url: string;
        };
    };
}
export type $defs = Record<string, never>;
export interface operations {
    resolveAlertSubjects: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResolveAlertSubjectsRequest"];
            };
        };
        responses: {
            /** @description One exact resolution per input */
            200: {
                headers: {
                    "X-Request-Id": components["headers"]["X-Request-Id"];
                    "X-Credits-Charged": components["headers"]["X-Credits-Charged"];
                    "X-Credits-Remaining": components["headers"]["X-Credits-Remaining"];
                    "X-RateLimit-Limit-Second": components["headers"]["X-RateLimit-Limit-Second"];
                    "X-RateLimit-Remaining-Second": components["headers"]["X-RateLimit-Remaining-Second"];
                    "X-RateLimit-Limit-Minute": components["headers"]["X-RateLimit-Limit-Minute"];
                    "X-RateLimit-Remaining-Minute": components["headers"]["X-RateLimit-Remaining-Minute"];
                    "X-RateLimit-Reset": components["headers"]["X-RateLimit-Reset"];
                    "RateLimit": components["headers"]["RateLimit"];
                    "RateLimit-Policy": components["headers"]["RateLimit-Policy"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        data: Array<components["schemas"]["AlertSubjectResolution"]>;
                        /** @description Always false; this bounded batch is not paginated */
                        has_more: boolean;
                        /** @description Always null */
                        next_cursor: null | string;
                        meta: Record<string, never>;
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            402: components["responses"]["PaymentRequired"];
            403: components["responses"]["Forbidden"];
            429: components["responses"]["TooManyRequests"];
            500: components["responses"]["InternalError"];
            503: components["responses"]["ServiceUnavailable"];
        };
    };
}
