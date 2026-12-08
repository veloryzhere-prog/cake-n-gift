import { createClient } from "@supabase/supabase-js";
import { createRequestId, errorResponse, jsonResponse, parseJsonObject } from "../_shared/http.ts";

function constantTimeEqual(left: string, right: string) {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) mismatch |= a[index] ^ b[index];
  return mismatch === 0;
}

Deno.serve(async (request: Request) => {
  const requestId = createRequestId();
  const fail = (message: string, status: number, code: string, retryable = false) =>
    errorResponse(message, status, { requestId, code, retryable });

  if (request.method !== "POST") return fail("Method not allowed.", 405, "METHOD_NOT_ALLOWED");

  const expectedSecret = Deno.env.get("ORDER_RESERVATION_CRON_SECRET");
  const suppliedSecret = request.headers.get("x-cron-secret") || "";
  if (!expectedSecret) {
    console.error("ORDER_RESERVATION_CRON_SECRET is not configured", { requestId });
    return fail("Reservation expiry worker is not configured.", 503, "WORKER_CONFIGURATION_MISSING", true);
  }
  if (!constantTimeEqual(suppliedSecret, expectedSecret)) {
    return fail("Not authorized.", 401, "WORKER_AUTHENTICATION_FAILED");
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Reservation expiry worker is missing Supabase configuration", { requestId });
    return fail("Reservation expiry worker is not configured.", 503, "SUPABASE_CONFIGURATION_MISSING", true);
  }

  const parsed = await parseJsonObject(request, 4096, { allowEmpty: true });
  if (!parsed.ok) return fail(parsed.message, parsed.status, parsed.code);
  const rawLimit = parsed.value.limit;
  const requestedLimit = rawLimit === undefined ? 100 : rawLimit;
  if (typeof requestedLimit !== "number" || !Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 500) {
    return fail("Batch limit must be an integer between 1 and 500.", 400, "INVALID_BATCH_LIMIT");
  }

  try {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await adminClient.rpc("expire_stale_order_reservations", {
      p_limit: requestedLimit,
    });
    if (error) {
      console.error("Reservation expiry RPC failed", { requestId, code: error.code });
      return fail("Expired reservations could not be processed.", 500, "RESERVATION_EXPIRY_FAILED", true);
    }

    return jsonResponse({
      success: true,
      expired_orders: Number(data || 0),
      processed_at: new Date().toISOString(),
    }, 200, { requestId });
  } catch (error) {
    console.error("Reservation expiry worker failed", {
      requestId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return fail("Expired reservations could not be processed.", 500, "RESERVATION_EXPIRY_FAILED", true);
  }
});
