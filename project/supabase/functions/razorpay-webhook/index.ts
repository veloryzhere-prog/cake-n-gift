import { createClient } from "@supabase/supabase-js";
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(a: string, b: string) { if (a.length !== b.length) return false; let diff = 0; for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i); return diff===0; }
Deno.serve(async (req) => {
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);
  const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET"), url = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !url || !service) return response({ error: "Webhook is not configured" }, 503);
  const raw = await req.text();
  if (raw.length > 1_000_000) return response({ error: "Payload too large" }, 413);
  const signature = req.headers.get("x-razorpay-signature") || "";
  const expected = await hmacHex(secret, raw);
  if (!constantTimeEqual(signature, expected)) return response({ error: "Invalid webhook signature" }, 401);
  try {
    const event = JSON.parse(raw);
    if (event.event !== "payment.captured") return response({ received: true, ignored: true });
    const payment = event.payload?.payment?.entity;
    const attemptId = payment?.notes?.payment_attempt_id;
    if (!payment?.id || !attemptId || !Number.isSafeInteger(payment.amount) || !event.id) return response({ error: "Payment event is incomplete" }, 400);
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data: attempt, error: lookupError } = await admin.from("payment_attempts").select("id,provider_order_id,amount_paise").eq("id", attemptId).maybeSingle();
    if (lookupError || !attempt || attempt.provider_order_id !== payment.order_id) return response({ error: "Payment attempt could not be matched" }, 409);
    const { data, error } = await admin.rpc("settle_razorpay_payment", { p_attempt_id: attempt.id, p_provider_payment_id: payment.id, p_amount_paise: payment.amount, p_event_id: event.id });
    if (error) { console.error("Razorpay settlement failed", error); return response({ error: "Payment settlement will be retried" }, 500); }
    return response({ received: true, result: data });
  } catch (error) { console.error("Razorpay webhook error", error); return response({ error: "Webhook processing failed" }, 500); }
});
