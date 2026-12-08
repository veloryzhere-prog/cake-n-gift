import { createClient } from "@supabase/supabase-js";
import { hasPermission } from "../_shared/permissions.ts";
import { createRequestId, corsHeaders, errorResponse, jsonResponse, parseAllowedOrigins, parseJsonObject, preflightResponse } from "../_shared/http.ts";

Deno.serve(async (request: Request) => {
  const requestId = createRequestId();
  let allowedOrigins: string[];
  try { allowedOrigins = parseAllowedOrigins(Deno.env.get("APP_ORIGINS")); }
  catch { return errorResponse("Order assignment is temporarily unavailable.", 503, { code: "INVALID_ORIGIN_CONFIGURATION", requestId }); }
  const headers = corsHeaders(request, { methods: "POST, OPTIONS", allowedOrigins });
  const respond = (body: unknown, status = 200) => jsonResponse(body, status, { requestId, headers });
  const fail = (message: string, status: number, code: string) => errorResponse(message, status, { requestId, headers, code });

  if (request.method === "OPTIONS") return preflightResponse(request, { methods: "POST, OPTIONS", allowedOrigins, requestId });
  if (request.method !== "POST") return fail("Method not allowed.", 405, "METHOD_NOT_ALLOWED");

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!supabaseUrl || !serviceRoleKey || !anonKey) return fail("Order service is not configured.", 503, "SERVICE_CONFIGURATION_MISSING");
    if (!token) return fail("Sign in to assign an order.", 401, "AUTHENTICATION_REQUIRED");

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return fail("Your session is invalid.", 401, "INVALID_SESSION");

    let allowed = false;
    try { allowed = await hasPermission(userClient, "fulfilment.manage"); }
    catch (error) {
      console.error("Order assignment permission check failed", { requestId, errorType: error instanceof Error ? error.name : "unknown" });
      return fail("Your fulfilment permissions could not be verified.", 503, "PERMISSION_CHECK_FAILED");
    }
    if (!allowed) return fail("You do not have permission to assign orders.", 403, "FULFILMENT_PERMISSION_REQUIRED");

    const parsed = await parseJsonObject(request, 4096);
    if (!parsed.ok) return fail(parsed.message, parsed.status, parsed.code);
    const orderId = typeof parsed.value.order_id === "string" ? parsed.value.order_id : "";
    const deliveryStaffId = typeof parsed.value.delivery_boy_id === "string" ? parsed.value.delivery_boy_id : "";
    if (!orderId || !deliveryStaffId) return fail("Order and delivery staff identifiers are required.", 400, "INVALID_ASSIGNMENT_INPUT");

    const adminClient = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: deliveryStaff, error: staffError } = await adminClient
      .from("staff_access_roles")
      .select("staff_id, access_roles!inner(role_key,is_active), staff!inner(is_active)")
      .eq("staff_id", deliveryStaffId)
      .eq("access_roles.role_key", "delivery_operator")
      .eq("access_roles.is_active", true)
      .eq("staff.is_active", true)
      .maybeSingle();
    if (staffError) {
      console.error("Delivery assignee lookup failed", { requestId, code: staffError.code });
      return fail("Delivery partner eligibility could not be verified.", 503, "ASSIGNEE_LOOKUP_FAILED");
    }
    if (!deliveryStaff) return fail("Selected staff member is not an active delivery operator.", 400, "INVALID_DELIVERY_OPERATOR");

    const { data: order, error: orderError } = await adminClient.from("orders").select("id, status").eq("id", orderId).maybeSingle();
    if (orderError || !order) return fail(orderError?.message || "Order not found.", 404, "ORDER_NOT_FOUND");
    if (["Pending", "Cancelled", "Rejected", "Delivered"].includes(order.status)) {
      return fail(`Orders with status ${order.status} cannot be assigned for delivery.`, 409, "ORDER_NOT_ASSIGNABLE");
    }

    const now = new Date().toISOString();
    const { data: updatedOrder, error: updateError } = await adminClient.from("orders")
      .update({ delivery_boy_id: deliveryStaffId, assigned_at: now, assigned_by: authData.user.id, delivery_status: "ASSIGNED", updated_at: now })
      .eq("id", orderId).select().single();
    if (updateError || !updatedOrder) {
      console.error("Order assignment update failed", { requestId, code: updateError?.code });
      return fail("Order assignment could not be saved.", 500, "ASSIGNMENT_WRITE_FAILED");
    }

    const { error: auditError } = await adminClient.from("audit_log").insert({
      actor: authData.user.email || authData.user.id, action: "assign_order", entity: "orders", entity_id: orderId,
      previous_value: null, new_value: { delivery_boy_id: deliveryStaffId, assigned_by: authData.user.id, request_id: requestId }, severity: "info",
    });
    if (auditError) console.error("Order assignment audit write failed", { requestId, code: auditError.code });

    const { error: notificationError } = await adminClient.from("notifications").insert({
      user_id: deliveryStaffId, order_id: orderId, type: "delivery_assigned", title: "New delivery assigned",
      message: `Order #${updatedOrder.order_number} has been assigned to you.`,
    });
    if (notificationError) console.error("Delivery assignment notification failed", { requestId, code: notificationError.code });

    return respond({ success: true, order: updatedOrder });
  } catch (error) {
    console.error("Order assignment failed", { requestId, errorType: error instanceof Error ? error.name : "unknown" });
    return fail("Order assignment could not be completed. Please retry.", 500, "ASSIGNMENT_FAILED");
  }
});
