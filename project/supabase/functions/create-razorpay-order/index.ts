import { createClient } from "@supabase/supabase-js";
const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, content-type, idempotency-key" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const keyId = Deno.env.get("RAZORPAY_KEY_ID"), keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!url || !anon || !service || !keyId || !keySecret) return reply({ error: "Online payments are not configured. Choose Cash on Delivery." }, 503);
    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Sign in to continue." }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { data: userData, error: authError } = await userClient.auth.getUser();
    if (authError || !userData.user) return reply({ error: "Your session is invalid." }, 401);
    const body = await req.json();
    if (!/^[0-9a-f-]{36}$/i.test(body.order_id || "")) return reply({ error: "A valid order is required." }, 400);
    const idempotency = req.headers.get("Idempotency-Key") || body.idempotency_key;
    if (typeof idempotency !== "string" || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotency)) return reply({ error: "A valid idempotency key is required." }, 400);
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data: order, error } = await admin.from("orders").select("id,user_id,total,payment_status,status").eq("id", body.order_id).eq("user_id", userData.user.id).maybeSingle();
    if (error || !order) return reply({ error: "Order not found." }, 404);
    if (order.status === "Cancelled" || order.status === "Rejected" || order.payment_status === "Paid") return reply({ error: "This order is not eligible for payment." }, 409);
    const amountPaise = Math.round(Number(order.total) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return reply({ error: "Order total is invalid." }, 422);
    const { data: existing } = await admin.from("payment_attempts").select("id,provider_order_id,amount_paise,status").eq("idempotency_key", idempotency).maybeSingle();
    if (existing?.provider_order_id) return reply({ success: true, payment_attempt_id: existing.id, razorpay_order_id: existing.provider_order_id, amount: existing.amount_paise, currency: "INR", key_id: keyId });
    const { data: attempt, error: insertError } = await admin.from("payment_attempts").insert({ order_id: order.id, customer_id: userData.user.id, provider: "razorpay", amount_paise: amountPaise, idempotency_key: idempotency }).select("id").single();
    if (insertError || !attempt) return reply({ error: "A payment attempt already exists or could not be created. Retry with the same request key." }, 409);
    const auth = btoa(`${keyId}:${keySecret}`);
    const providerResponse = await fetch("https://api.razorpay.com/v1/orders", { method: "POST", headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" }, body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt: `ds-${order.id.slice(0, 24)}`, notes: { internal_order_id: order.id, payment_attempt_id: attempt.id } }) });
    const providerBody = await providerResponse.json();
    if (!providerResponse.ok || !providerBody.id) {
      await admin.from("payment_attempts").update({ status: "failed", failure_description: "Provider order creation failed" }).eq("id", attempt.id);
      console.error("Razorpay order creation failed", providerBody);
      return reply({ error: "Payment provider could not start checkout. No payment was taken." }, 502);
    }
    await admin.from("payment_attempts").update({ provider_order_id: providerBody.id, status: "created" }).eq("id", attempt.id);
    return reply({ success: true, payment_attempt_id: attempt.id, razorpay_order_id: providerBody.id, amount: amountPaise, currency: "INR", key_id: keyId });
  } catch (error) { console.error("create-razorpay-order failed", error); return reply({ error: "Payment could not be started. Please retry." }, 500); }
});
