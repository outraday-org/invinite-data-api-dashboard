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
         *     A failed directory or coverage read returns `503` rather than an unknown or optimistic result. This read creates no alerts and does not enable evaluation or delivery.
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
    schemas: {
        AlertSubjectIdentifierInput: {
            /** @enum {string} */
            kind: "symbol" | "cik";
            value: string;
        };
        AlertSubjectContext: {
            /** @enum {string} */
            type: "filing" | "filing_keyword" | "news" | "news_keyword" | "earnings_call" | "earnings_call_keyword" | "dividend" | "halt" | "fundamental_metric" | "earnings_results" | "event_countdown" | "price" | "price_move" | "volume_spike" | "price_reminder" | "indicator" | "script" | "macro" | "insider_trade" | "holder_change" | "ipo_stage" | "beneficial_ownership" | "insider_sale_notice";
            event?: string;
            volume_mode?: string;
            /** @enum {string} */
            asset_class?: "stock" | "us_stock" | "crypto" | "commodity";
        };
        AlertSubjectResolution: {
            input: components["schemas"]["AlertSubjectIdentifier"];
            /** @enum {string} */
            status: "found" | "unknown" | "ambiguous" | "unverified";
            subjects: components["schemas"]["AlertSubject"][];
            /** @description For a CIK of an earlier legal entity: the listed company that goes on in its place ({symbol, cik}); else null. */
            successor: {
                /**
                 * @description Ticker
                 * @example XOM
                 */
                symbol: string;
                /**
                 * @description SEC CIK, 10 digits
                 * @example 0002115436
                 */
                cik: string;
            } | null;
        };
        AlertSubjectIdentifier: {
            /** @enum {string} */
            kind: "symbol" | "cik";
            value: string;
        };
        AlertSubject: {
            key: string;
            /** @enum {string} */
            kind: "stock" | "etf" | "closed_end_fund" | "etn" | "filer" | "crypto" | "commodity";
            symbol: string | null;
            cik: string | null;
            name: string | null;
            logo_url: string | null;
            exchange: string | null;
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
            code: "invalid_parameter" | "unknown_parameter" | "cursor_mismatch" | "not_covered" | "excluded" | "not_found" | "plan_required" | "insufficient_credits" | "rate_limited" | "idempotency_in_flight" | "internal" | "unauthorized" | "forbidden" | "unavailable" | "conflict" | "alert_user_limit_reached" | "alert_user_paused" | "restart_required" | "free_ip_rate_limited" | "free_ip_credits_exhausted" | "ambiguous_name" | "update_base_unusable";
            /**
             * @description The query parameter the problem is about
             * @example limit
             */
            param?: string | null;
            /** @description Every parameter problem of a 400 (always present on a 400; a single refusal is its one issue), ordered by `path` then `reason`; at most eight, `omitted_count` names the rest */
            errors?: {
                /** @description Parameter (dotted for a body field: `condition.symbol`) */
                param: string | null;
                /**
                 * @description Code
                 * @enum {string}
                 */
                code: "invalid_parameter" | "unknown_parameter" | "cursor_mismatch" | "not_covered" | "excluded" | "not_found" | "plan_required" | "insufficient_credits" | "rate_limited" | "idempotency_in_flight" | "internal" | "unauthorized" | "forbidden" | "unavailable" | "conflict" | "alert_user_limit_reached" | "alert_user_paused" | "restart_required" | "free_ip_rate_limited" | "free_ip_credits_exhausted" | "ambiguous_name" | "update_base_unusable";
                /** @description Explanation */
                detail: string;
                /**
                 * @description Why the parameter was refused: an undeclared name (`unknown_key`), a missing one (`required`), a wrong `type`, a value outside the allowed list (`enum`), a malformed value (`format`), a number or date out of bounds (`range`), parameters that cannot be combined (`conflict`) or too many / too long (`limit`)
                 * @example enum
                 * @enum {string}
                 */
                reason?: "unknown_key" | "required" | "type" | "enum" | "format" | "range" | "conflict" | "limit";
                /**
                 * @description JSON Pointer (RFC 6901) of the parameter inside the request part named by `in` (`/period`, `/condition/rules/0/value`); `""` is the whole part
                 * @example /period
                 */
                path?: string;
                /**
                 * @description The request part `path` points into
                 * @example query
                 * @enum {string}
                 */
                in?: "path" | "query" | "body" | "header";
                /** @description The constraint the value must meet, from the operation's schema (only the members that apply) */
                expected?: {
                    /**
                     * @description Expected JSON type
                     * @example integer
                     */
                    type?: string;
                    /**
                     * @description Allowed values (sent only when there are at most 50)
                     * @example [
                     *       "annual",
                     *       "quarterly",
                     *       "ytd",
                     *       "ttm"
                     *     ]
                     */
                    enum?: string[];
                    /**
                     * @description Expected format (`date`, `date-time`, …)
                     * @example date
                     */
                    format?: string;
                    /**
                     * @description Regular expression the value must match
                     * @example ^\d{10}-\d{2}-\d{6}$
                     */
                    pattern?: string;
                    /**
                     * @description Smallest allowed value
                     * @example 1
                     */
                    minimum?: number;
                    /**
                     * @description Largest allowed value
                     * @example 200
                     */
                    maximum?: number;
                    /**
                     * @description The value must be above this
                     * @example 0
                     */
                    exclusive_minimum?: number;
                    /**
                     * @description The value must be below this
                     * @example 100
                     */
                    exclusive_maximum?: number;
                    /**
                     * @description Fewest characters
                     * @example 2
                     */
                    min_length?: number;
                    /**
                     * @description Most characters
                     * @example 128
                     */
                    max_length?: number;
                    /**
                     * @description Fewest list items
                     * @example 1
                     */
                    min_items?: number;
                    /**
                     * @description Most list items
                     * @example 50
                     */
                    max_items?: number;
                    /**
                     * @description `unknown_key`: the accepted names (sent only when there are at most 50)
                     * @example [
                     *       "company",
                     *       "limit",
                     *       "period"
                     *     ]
                     */
                    keys?: string[];
                    /**
                     * @description `conflict`: JSON Pointers of the parameters this one cannot be combined with
                     * @example [
                     *       "/as_of"
                     *     ]
                     */
                    conflicts_with?: string[];
                };
                /**
                 * @description What to do about this parameter: one imperative sentence ending with a period
                 * @example Set period to quarterly.
                 */
                remedy?: string;
                /**
                 * @description The one accepted name or value the sent one is a single-edit typo of; offered, never applied
                 * @example quarterly
                 */
                suggestion?: string;
            }[];
            /**
             * @description How many more issues exist beyond the eight in `errors` (absent when none)
             * @example 3
             */
            omitted_count?: number;
            /**
             * @description What to do next: one imperative sentence ending with a period, surface neutral (no CLI command, no HTTP status number). A per-code default when the operation gives none
             * @example Pass a limit of at most 200, or walk the pages with next_cursor.
             */
            remedy: string;
            /**
             * @description The kind of next step: correct the request (`edit`), look the right id up (`discover`), wait `retry_after_ms` (`wait`), send a valid key (`authenticate`), let the person choose (`ask`) or stop (`stop`; plan, credits, licence, coverage). Unknown future values mean `stop`
             * @example edit
             * @enum {string}
             */
            action?: "edit" | "discover" | "wait" | "authenticate" | "ask" | "stop";
            /**
             * @description True only when the UNCHANGED request is a safe read refused by a transient condition (rate limit, outage) and may be sent again after `retry_after_ms`; always false for writes and for anything that needs a change
             * @example false
             */
            retryable?: boolean;
            /**
             * @description The `Retry-After` delay in milliseconds, on a `wait` that carries a usable one
             * @example 2000
             */
            retry_after_ms?: number;
            /**
             * @description Machine-readable reason for a refusal such as `update_base_unusable` or `export_expired`
             * @example too_old
             */
            reason?: string;
            /**
             * @description Credits required for a measured bulk export or download on 402 `insufficient_credits` or 409 `conflict` (`max_credits` exceeded)
             * @example 165
             */
            credits_required?: number;
            /**
             * @description The created export's id when a 402 or 409 refusal happens after export creation
             * @example bx_01JDXR2A4B6C8D0E2F4G6H8J0K
             */
            export_id?: string;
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
                RateLimit: components["headers"]["RateLimit"];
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
    parameters: never;
    requestBodies: never;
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
        RateLimit: string;
        /** @description IETF RateLimit-Policy header */
        "RateLimit-Policy": string;
        /** @description Seconds to wait before retrying */
        "Retry-After": number;
    };
    pathItems: never;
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
                /**
                 * @example {
                 *       "inputs": [
                 *         {
                 *           "kind": "symbol",
                 *           "value": "AAPL"
                 *         }
                 *       ],
                 *       "context": {
                 *         "type": "filing"
                 *       }
                 *     }
                 */
                "application/json": {
                    inputs: components["schemas"]["AlertSubjectIdentifierInput"][];
                    context: components["schemas"]["AlertSubjectContext"];
                };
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
                    RateLimit: components["headers"]["RateLimit"];
                    "RateLimit-Policy": components["headers"]["RateLimit-Policy"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        data: components["schemas"]["AlertSubjectResolution"][];
                        /** @description Always false; this bounded batch is not paginated */
                        has_more: boolean;
                        /** @description Always null */
                        next_cursor: string | null;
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
