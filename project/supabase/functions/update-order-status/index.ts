import { createClient } from "@supabase/supabase-js";
import { hasAnyPermission } from "../_shared/permissions.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const notifications: Record<string, { type: string; title: string; message: string }> = {
  Confirmed: { type: "order_confirmed", title: "Order Confirmed", message: "Your order has been confirmed and is being processed." },
  Preparing: { type: "order_processing", title: "Order Being Prepared", message: "The store is now preparing your order." },
  "Ready for Delivery": { type: "order_ready", title: "Order Ready for Delivery", message: "Your order is packed and ready for delivery." },
  "Out for Delivery": { type: "out_for_delivery", title: "Out for Delivery", message: "Your order is out for delivery and will arrive soon." },
  Delivered: { type: "order_delivered", title: "Order Delivered", message: "Your order has been delivered. Thank you for shopping with us!" },
  Cancelled: { type: "order_cancelled", title: "Order Cancelled", message: "Your order has been cancelled." },
  Rejected: { type: "order_rejected", title: "Order Rejected", message: "The store could not accept this order." },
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
    if (!token) return respond({ error: "Sign in to update this order." }, 401);

    const userClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !userData.user) return respond({ error: "Your session is invalid. Please sign in again." }, 401);
    const body = await req.json() as {
      order_id?: string;
      status?: string;
      courier?: string;
      tracking_number?: string;
      tracking_url?: string;
    };
    const statuses = ["Confirmed", "Preparing", "Ready for Delivery", "Out for Delivery", "Delivered", "Cancelled", "Rejected"];
    if (!body.order_id || !body.status || !statuses.includes(body.status)) {
      return respond({ error: "A valid order ID and next status are required." }, 400);
    }

    const requiredPermissions = ["Cancelled", "Rejected"].includes(body.status)
      ? ["orders.cancel"]
      : ["orders.update", "delivery.update_assigned"];
    let allowed = false;
    try {
      allowed = await hasAnyPermission(userClient, requiredPermissions);
    } catch (permissionError) {
      console.error("Order status permission check failed", {
        errorType: permissionError instanceof Error ? permissionError.name : "unknown",
      });
      return respond({ error: "Your permissions could not be verified. Please retry." }, 503);
    }
    if (!allowed) return respond({ error: "You do not have permission to perform this order transition." }, 403);

    const adminClient = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: order, error } = await adminClient.rpc("transition_order_status", {
      p_order_id: body.order_id,
      p_actor_id: userData.user.id,
      p_status: body.status,
      p_courier: body.courier || null,
      p_tracking_number: body.tracking_number || null,
      p_tracking_url: body.tracking_url || null,
    });
    if (error || !order) {
      const message = error?.message || "Order status could not be updated.";
      const status = /not authorized|only authorized|not assigned/i.test(message) ? 403 : /not found/i.test(message) ? 404 : 409;
      return respond({ error: message }, status);
    }

    if (body.status === "Out for Delivery" || body.status === "Delivered") {
      const eventCode = body.status === "Delivered" ? "delivered" : "out_for_delivery";
      const { error: trackingEventError } = await adminClient.rpc("delivery_append_tracking_event", {
        p_order_id: order.id,
        p_event_code: eventCode,
        p_title: body.status === "Delivered" ? "Delivered" : "Out for delivery",
        p_description: body.status === "Delivered" ? "Your order has been delivered." : "Your order is on its way.",
        p_location: null,
        p_is_customer_visible: true,
        p_source: "order_status",
      });
      if (trackingEventError) {
        // Keep the existing order lifecycle functional while Part 08 is being staged.
        console.error("Delivery timeline event could not be recorded", { requestId: crypto.randomUUID(), code: trackingEventError.code });
      }
    }

    const notification = notifications[body.status];
    if (notification && order.user_id) {
      const message = body.status === "Out for Delivery" && (body.courier || body.tracking_number)
        ? `Your order is out for delivery via ${body.courier || "your delivery partner"}${body.tracking_number ? ` (Tracking: ${body.tracking_number})` : ""}`
        : notification.message;
      const { error: notificationError } = await adminClient.from("notifications").insert({
        user_id: order.user_id,
        order_id: order.id,
        type: notification.type,
        title: notification.title,
        message,
      });
      if (notificationError) console.error("Could not notify customer of order status change", notificationError);
    }
    return respond({ success: true, order });
  } catch (error) {
    console.error("Order status update failed", error);
    return respond({ error: "Order status could not be updated. Please try again." }, 500);
  }
});
