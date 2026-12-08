import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, Idempotency-Key",
};

type CartLine = { product_id: string; quantity: number };
type CheckoutAddress = {
  label?: string;
  name: string;
  phone: string;
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
  landmark?: string;
  delivery_instructions?: string;
  latitude: number;
  longitude: number;
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error("Order service is missing Supabase configuration");
      return jsonResponse({ error: "Ordering is temporarily unavailable." }, 503);
    }

    const authorization = req.headers.get("Authorization");
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (!token) return jsonResponse({ error: "Sign in to place an order." }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !userData.user) return jsonResponse({ error: "Your session is invalid. Please sign in again." }, 401);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const body = await req.json() as {
      items?: CartLine[];
      address?: CheckoutAddress;
      payment_method?: string;
      coupon_code?: string | null;
      coupon_id?: string | null;
      idempotency_key?: string;
    };

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) {
      return jsonResponse({ error: "Add between 1 and 100 products to your order." }, 400);
    }
    if (body.payment_method !== "COD") {
      return jsonResponse({ error: "Online payment is not available yet. Select Cash on Delivery." }, 400);
    }
    const suppliedIdempotencyKey = req.headers.get("Idempotency-Key") || body.idempotency_key;
    const idempotencyKey = suppliedIdempotencyKey || crypto.randomUUID();
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
      return jsonResponse({ error: "Checkout request key is invalid. Refresh checkout and try again." }, 400);
    }

    const address = body.address;
    if (!address || typeof address !== "object") {
      return jsonResponse({ error: "A delivery address is required." }, 400);
    }
    const latitude = Number(address.latitude);
    const longitude = Number(address.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return jsonResponse({ error: "Save this address with a valid delivery location and try again." }, 400);
    }

    const requested = new Map<string, number>();
    for (const item of body.items) {
      if (!/^[0-9a-f-]{36}$/i.test(item?.product_id || "") ||
          !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) {
        return jsonResponse({ error: "Each order line must have a valid product and quantity." }, 400);
      }
      const quantity = (requested.get(item.product_id) || 0) + item.quantity;
      if (quantity > 100) return jsonResponse({ error: "A product quantity cannot exceed 100." }, 400);
      requested.set(item.product_id, quantity);
    }

    const normalizedAddress = {
      label: address.label || "Home",
      name: address.name.trim(),
      phone: address.phone.trim(),
      address: address.address.trim(),
      city: address.city || "",
      state: address.state || "",
      pincode: address.pincode || "",
      landmark: address.landmark || "",
      delivery_instructions: typeof address.delivery_instructions === "string" ? address.delivery_instructions.trim().slice(0, 400) : "",
      latitude,
      longitude,
    };
    const normalizedItems = Array.from(requested, ([product_id, quantity]) => ({ product_id, quantity }));

    // Resolve completed retries before checking mutable store hours, delivery
    // radius or fees. The database verifies the key is bound to this exact
    // customer/address/cart/coupon request.
    const { data: replayOrder, error: replayError } = await adminClient.rpc(
      "lookup_checkout_order_idempotency",
      {
        p_user_id: userData.user.id,
        p_idempotency_key: idempotencyKey,
        p_address: normalizedAddress,
        p_items: normalizedItems,
        p_coupon_id: body.coupon_id || null,
        p_coupon_code: body.coupon_code?.trim().toUpperCase() || null,
      },
    );
    if (replayError) {
      const message = replayError.message || "Checkout request could not be verified.";
      if (/already used for a different request/i.test(message)) {
        return jsonResponse({ error: message }, 409);
      }
      console.error("Checkout idempotency lookup failed", replayError);
      return jsonResponse({ error: "Checkout could not be verified. Please retry safely." }, 503);
    }
    if (replayOrder) return jsonResponse({ success: true, order: replayOrder });

    const { data: storeSettings, error: storeError } = await adminClient
      .from("store_settings")
      .select("store_lat, store_lng, delivery_radius_km")
      .eq("id", 1)
      .maybeSingle();
    if (storeError || !storeSettings || storeSettings.store_lat == null || storeSettings.store_lng == null) {
      console.error("Store delivery configuration is unavailable", storeError);
      return jsonResponse({ error: "Delivery is temporarily unavailable because the store location is not configured." }, 503);
    }

    const { data: settingRows, error: settingsError } = await adminClient
      .from("dev_settings")
      .select("key, value")
      .in("key", ["store_status", "delivery_fee", "free_delivery_threshold", "min_order_value", "cod_enabled", "cod_min", "cod_max"]);
    if (settingsError) {
      console.error("Checkout settings could not be loaded", settingsError);
      return jsonResponse({ error: "Ordering is temporarily unavailable. Please try again later." }, 503);
    }
    const settings = new Map((settingRows || []).map((row) => [row.key, row.value]));
    const amountSetting = (key: string, fallback: number) => {
      const value = Number(settings.get(key) ?? fallback);
      return Number.isFinite(value) && value >= 0 ? value : null;
    };
    const deliveryFee = amountSetting("delivery_fee", 0);
    const freeDeliveryThreshold = amountSetting("free_delivery_threshold", 199);
    const minOrder = amountSetting("min_order_value", 0);
    const codMin = amountSetting("cod_min", 0);
    const codMax = amountSetting("cod_max", 5000);
    if ([deliveryFee, freeDeliveryThreshold, minOrder, codMin, codMax].some((value) => value === null)) {
      console.error("Checkout settings contain invalid numeric values");
      return jsonResponse({ error: "Ordering is temporarily unavailable because store settings are invalid." }, 503);
    }
    if ((settings.get("store_status") ?? "open") !== "open") {
      return jsonResponse({ error: "The store is not accepting orders right now." }, 403);
    }
    if (settings.get("cod_enabled") === "false") {
      return jsonResponse({ error: "Cash on Delivery is currently unavailable." }, 400);
    }

    // When delivery zones have been configured, they become the authoritative
    // postcode/fee rules. Empty zones preserve the existing radius + global-fee
    // behaviour during rollout. The basket subtotal is read from trusted product
    // rows, never accepted from the browser.
    let deliveryFeeForOrder = deliveryFee;
    let freeThresholdForOrder = freeDeliveryThreshold;
    let minimumOrderForOrder = minOrder;
    const { data: activeDeliveryZones, error: zoneConfigError } = await adminClient
      .from("delivery_zones")
      .select("id")
      .eq("is_active", true)
      .limit(1);
    const missingZoneSchema = zoneConfigError && (zoneConfigError.code === "PGRST205" || zoneConfigError.code === "42P01" || /does not exist|schema cache/i.test(zoneConfigError.message));
    if (zoneConfigError && !missingZoneSchema) {
      console.error("Delivery zone configuration could not be checked", { code: zoneConfigError.code });
      return jsonResponse({ error: "Delivery availability could not be verified. Please retry." }, 503);
    }
    if (!missingZoneSchema && (activeDeliveryZones || []).length > 0) {
      if (!/^\d{5,10}$/.test(normalizedAddress.pincode.trim())) {
        return jsonResponse({ error: "Enter a valid postal code for delivery." }, 400);
      }
      const { data: quoteProducts, error: quoteProductError } = await adminClient
        .from("products")
        .select("id,price,is_active")
        .in("id", Array.from(requested.keys()));
      if (quoteProductError || (quoteProducts || []).length !== requested.size || (quoteProducts || []).some((product) => !product.is_active)) {
        return jsonResponse({ error: "One or more products are no longer available. Refresh your cart." }, 409);
      }
      const trustedSubtotal = (quoteProducts || []).reduce((sum, product) =>
        sum + Number(product.price) * (requested.get(product.id) || 0), 0);
      const { data: deliveryQuotes, error: deliveryQuoteError } = await adminClient.rpc("delivery_quote_for_postcode", {
        p_postal_code: normalizedAddress.pincode.trim(),
        p_subtotal: trustedSubtotal,
      });
      if (deliveryQuoteError) {
        console.error("Delivery zone quote failed", { code: deliveryQuoteError.code });
        return jsonResponse({ error: "Delivery availability could not be verified. Please retry." }, 503);
      }
      const deliveryQuote = Array.isArray(deliveryQuotes) ? deliveryQuotes[0] : deliveryQuotes;
      if (!deliveryQuote?.serviceable) {
        return jsonResponse({ error: "Delivery is not available for this postal code." }, 400);
      }
      minimumOrderForOrder = Math.max(minimumOrderForOrder, Number(deliveryQuote.minimum_order_value || 0));
      if (trustedSubtotal < minimumOrderForOrder) {
        return jsonResponse({ error: `The minimum order for this delivery area is ₹${minimumOrderForOrder.toFixed(2)}.` }, 400);
      }
      deliveryFeeForOrder = Number(deliveryQuote.delivery_fee);
      // The fee has already been computed from the zone's threshold. Prevent
      // the legacy global threshold inside the order RPC from waiving it again.
      freeThresholdForOrder = 999999999999999;
    }

    const radius = Number(storeSettings.delivery_radius_km);
    const actualDistance = distanceKm(
      Number(storeSettings.store_lat),
      Number(storeSettings.store_lng),
      latitude,
      longitude,
    );
    if (!Number.isFinite(radius) || actualDistance > radius) {
      return jsonResponse({
        error: `Delivery is unavailable at this location (${actualDistance.toFixed(2)} km away; service area is ${Number.isFinite(radius) ? radius.toFixed(1) : "not configured"} km).`,
      }, 400);
    }

    const { data: order, error: orderError } = await adminClient.rpc("create_order_with_inventory_idempotent", {
      p_user_id: userData.user.id,
      p_address: normalizedAddress,
      p_items: normalizedItems,
      p_delivery_fee_setting: deliveryFeeForOrder,
      p_free_delivery_threshold: freeThresholdForOrder,
      p_coupon_id: body.coupon_id || null,
      p_coupon_code: body.coupon_code?.trim().toUpperCase() || null,
      p_min_order: minimumOrderForOrder,
      p_cod_min: codMin,
      p_cod_max: codMax,
      p_idempotency_key: idempotencyKey,
    });
    if (orderError || !order) {
      const message = orderError?.message || "Order could not be created.";
      if (/insufficient stock|unavailable|coupon|minimum order|outside the cash/i.test(message)) {
        return jsonResponse({ error: message }, 409);
      }
      console.error("Transactional order creation failed", orderError);
      return jsonResponse({ error: "Order could not be created. Please try again." }, 500);
    }

    // Customer and operator notifications are committed by the checkout RPC in
    // the same database transaction as the order. Do not insert them here: a
    // replayed idempotent request must never create duplicate notifications.

    const { error: profileError } = await adminClient.from("profiles").upsert({
      id: userData.user.id,
      full_name: normalizedAddress.name,
      email: userData.user.email || null,
      phone: normalizedAddress.phone,
      updated_at: new Date().toISOString(),
    });
    if (profileError) console.error("Customer profile could not be refreshed after checkout", profileError);

    return jsonResponse({
      success: true,
      order: { ...order, delivery_distance_km: Number(actualDistance.toFixed(2)) },
    });
  } catch (error) {
    console.error("Order request failed", error);
    return jsonResponse({ error: "Order could not be created. Please try again." }, 500);
  }
});
