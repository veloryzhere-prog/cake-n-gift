import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!url || !serviceKey || !anonKey) return respond({ error: "Order service is not configured." }, 503);
    if (!token) return respond({ error: "Sign in to cancel this order." }, 401);

    const userClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: userData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !userData.user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);
    const body = await req.json() as { order_id?: string; reason?: string };
    if (!body.order_id || !body.reason?.trim()) return respond({ error: "Order ID and cancellation reason are required." }, 400);

    const adminClient = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await adminClient.rpc("cancel_order_and_restore_inventory", {
      p_order_id: body.order_id,
      p_user_id: userData.user.id,
      p_reason: body.reason.trim(),
    });
    if (error || !data) {
      const message = error?.message || "Order could not be cancelled.";
      const status = /not found/i.test(message) ? 404 : /not authorized/i.test(message) ? 403 : 409;
      return respond({ error: message }, status);
    }
    return respond({ success: true, order_id: data.id, order_number: data.order_number, status: data.status });
  } catch (error) {
    console.error("Order cancellation failed", error);
    return respond({ error: "Order could not be cancelled. Please try again." }, 500);
  }
});
