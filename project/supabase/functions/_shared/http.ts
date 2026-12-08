/**
 * Shared HTTP contracts for The Daily Shop Supabase Edge Functions.
 *
 * Compatibility rule: `error` remains a string because existing storefront and
 * admin callers read body.error directly. New metadata is additive.
 */

export type JsonObject = Record<string, unknown>;

export type JsonObjectResult =
  | { ok: true; value: JsonObject }
  | { ok: false; status: 400 | 413; code: "INVALID_JSON" | "INVALID_BODY" | "BODY_TOO_LARGE"; message: string };

export function createRequestId(): string {
  return crypto.randomUUID();
}

function statusCode(status: number): string {
  if (status === 400) return "INVALID_REQUEST";
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 422) return "VALIDATION_FAILED";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "SERVICE_ERROR";
  return "REQUEST_FAILED";
}

export function jsonResponse(
  body: unknown,
  status = 200,
  options: { requestId?: string; headers?: HeadersInit } = {},
): Response {
  const requestId = options.requestId ?? createRequestId();
  let responseBody: unknown = body;

  if (body && typeof body === "object" && !Array.isArray(body)) {
    const objectBody = body as JsonObject;
    responseBody = {
      ...objectBody,
      ...(typeof objectBody.error === "string" && status >= 400
        ? {
          code: typeof objectBody.code === "string" ? objectBody.code : statusCode(status),
          retryable: typeof objectBody.retryable === "boolean"
            ? objectBody.retryable
            : status === 429 || status >= 500,
        }
        : {}),
      request_id: requestId,
    };
  } else {
    responseBody = { data: body, request_id: requestId };
  }

  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Request-ID", requestId);

  return new Response(JSON.stringify(responseBody), { status, headers });
}

export function errorResponse(
  message: string,
  status: number,
  options: { code?: string; retryable?: boolean; requestId?: string; headers?: HeadersInit } = {},
): Response {
  return jsonResponse({
    error: message,
    ...(options.code ? { code: options.code } : {}),
    ...(typeof options.retryable === "boolean" ? { retryable: options.retryable } : {}),
  }, status, options);
}

export function corsHeaders(
  request: Request,
  options: { methods: string; allowedOrigins: string[] },
): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": options.methods,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
  });
  const origin = request.headers.get("Origin");
  if (origin && options.allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

export function preflightResponse(
  request: Request,
  options: { methods: string; allowedOrigins: string[]; requestId?: string },
): Response {
  const headers = corsHeaders(request, options);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Request-ID", options.requestId ?? createRequestId());
  return new Response(null, { status: 204, headers });
}

export async function parseJsonObject(
  request: Request,
  maxBytes: number,
  options: { allowEmpty?: boolean } = {},
): Promise<JsonObjectResult> {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength && Number(contentLength) > maxBytes) {
    return { ok: false, status: 413, code: "BODY_TOO_LARGE", message: "Request body is too large." };
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, status: 400, code: "INVALID_BODY", message: "Request body could not be read." };
  }

  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    return { ok: false, status: 413, code: "BODY_TOO_LARGE", message: "Request body is too large." };
  }
  if (!raw.trim() && options.allowEmpty) return { ok: true, value: {} };
  if (!raw.trim()) return { ok: false, status: 400, code: "INVALID_BODY", message: "Request body is required." };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, code: "INVALID_JSON", message: "Request body must be valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, status: 400, code: "INVALID_BODY", message: "Request body must be a JSON object." };
  }
  return { ok: true, value: parsed as JsonObject };
}

export function parseAllowedOrigins(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      try {
        const parsed = new URL(origin);
        if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
          throw new Error("Origin must use HTTPS outside local development.");
        }
        if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
          throw new Error("Allowed origins must not include paths, query strings or fragments.");
        }
        return parsed.origin;
      } catch {
        throw new Error("APP_ORIGINS contains an invalid origin.");
      }
    });
}
