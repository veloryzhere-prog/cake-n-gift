import { createClient } from "@supabase/supabase-js";
import { hasPermission } from "../_shared/permissions.ts";
import {
  createRequestId,
  corsHeaders,
  errorResponse,
  jsonResponse,
  parseAllowedOrigins,
  parseJsonObject,
  preflightResponse,
} from "../_shared/http.ts";

Deno.serve(async (request: Request) => {
  const requestId = createRequestId();
  let allowedOrigins: string[] = [];
  try {
    allowedOrigins = parseAllowedOrigins(Deno.env.get("APP_ORIGINS"));
  } catch {
    console.error("WhatsApp APP_ORIGINS configuration is invalid", { requestId });
    return errorResponse("Messaging is temporarily unavailable.", 503, {
      code: "INVALID_ORIGIN_CONFIGURATION", requestId,
    });
  }

  const headers = corsHeaders(request, { methods: "POST, OPTIONS", allowedOrigins });
  const respond = (body: unknown, status = 200) => jsonResponse(body, status, { requestId, headers });
  const fail = (message: string, status: number, code: string, retryable = false) =>
    errorResponse(message, status, { requestId, headers, code, retryable });

  if (request.method === "OPTIONS") {
    return preflightResponse(request, { methods: "POST, OPTIONS", allowedOrigins, requestId });
  }
  if (request.method !== "POST") return fail("Method not allowed.", 405, "METHOD_NOT_ALLOWED");

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const providerUrl = Deno.env.get("WHATSAPP_PROVIDER_URL");
    const providerToken = Deno.env.get("WHATSAPP_PROVIDER_TOKEN");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error("WhatsApp function is missing Supabase configuration", { requestId });
      return fail("Messaging is temporarily unavailable.", 503, "SUPABASE_CONFIGURATION_MISSING", true);
    }

    const authorization = request.headers.get("Authorization");
    const accessToken = authorization?.replace(/^Bearer\s+/i, "");
    if (!accessToken) return fail("Sign in to send a customer message.", 401, "AUTHENTICATION_REQUIRED");

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);
    if (authError || !authData.user) {
      return fail("Your session is invalid. Please sign in again.", 401, "INVALID_SESSION");
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    let canSendMessages = false;
    try {
      canSendMessages = await hasPermission(authClient, "notifications.send");
    } catch (permissionError) {
      console.error("WhatsApp permission check failed", {
        requestId,
        errorType: permissionError instanceof Error ? permissionError.name : "unknown",
      });
      return fail("Messaging permissions could not be verified.", 503, "AUTHORIZATION_LOOKUP_FAILED", true);
    }
    if (!canSendMessages) {
      return fail("You do not have permission to send customer messages.", 403, "STAFF_PERMISSION_REQUIRED");
    }

    const { data: whatsappFlag, error: flagError } = await adminClient
      .from("feature_flags")
      .select("is_enabled, status")
      .eq("id", "whatsapp")
      .maybeSingle();
    if (flagError) {
      console.error("WhatsApp feature configuration could not be checked", { requestId, code: flagError.code });
      return fail("Messaging availability could not be verified.", 503, "FEATURE_FLAG_LOOKUP_FAILED", true);
    }
    if (!whatsappFlag?.is_enabled || whatsappFlag.status === "not_configured") {
      return fail("WhatsApp Business messaging is disabled by store configuration.", 403, "FEATURE_DISABLED");
    }

    const parsed = await parseJsonObject(request, 8192);
    if (!parsed.ok) return fail(parsed.message, parsed.status, parsed.code);

    const recipient = typeof parsed.value.to === "string" ? parsed.value.to.replace(/\D/g, "") : "";
    const message = typeof parsed.value.body === "string" ? parsed.value.body.trim() : "";
    if (recipient.length < 8 || recipient.length > 15 || !message || message.length > 4000) {
      return fail("A valid recipient and message of up to 4,000 characters are required.", 400, "INVALID_MESSAGE_INPUT");
    }

    if (!providerUrl || !providerToken) {
      return fail("WhatsApp Business messaging is not configured on the server.", 503, "PROVIDER_CONFIGURATION_MISSING");
    }
    let parsedProviderUrl: URL;
    try {
      parsedProviderUrl = new URL(providerUrl);
    } catch {
      return fail("WhatsApp provider configuration is invalid.", 503, "PROVIDER_URL_INVALID");
    }
    if (parsedProviderUrl.protocol !== "https:") {
      return fail("WhatsApp provider endpoint must use HTTPS.", 503, "PROVIDER_HTTPS_REQUIRED");
    }

    let providerResponse: Response;
    try {
      providerResponse = await fetch(parsedProviderUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${providerToken}`,
        },
        body: JSON.stringify({ to: recipient, type: "text", text: { body: message } }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      console.error("WhatsApp provider request failed", {
        requestId,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return fail("The WhatsApp provider could not be reached. Check the message status before retrying.", 502, "PROVIDER_UNREACHABLE", true);
    }

    if (!providerResponse.ok) {
      console.error("WhatsApp provider returned a non-success status", { requestId, status: providerResponse.status });
      return fail("The WhatsApp provider could not send the message.", 502, "PROVIDER_REJECTED", providerResponse.status >= 500);
    }

    // Record the action without storing the recipient's full phone number or message body.
    const { error: auditError } = await adminClient.from("audit_log").insert({
      actor: authData.user.id,
      action: "whatsapp_message_sent",
      entity: "whatsapp",
      entity_id: crypto.randomUUID(),
      new_value: {
        recipient_suffix: recipient.slice(-4),
        message_characters: message.length,
        request_id: requestId,
      },
    });
    if (auditError) console.error("WhatsApp send succeeded but its audit event could not be recorded", { requestId, code: auditError.code });

    return respond({ success: true });
  } catch (error) {
    console.error("WhatsApp send operation failed", {
      requestId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return fail("The WhatsApp message could not be sent. Please check its status before retrying.", 500, "WHATSAPP_SEND_FAILED", true);
  }
});
