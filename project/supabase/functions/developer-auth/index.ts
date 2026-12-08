import { createClient } from "@supabase/supabase-js";

const jsonHeaders = { "Content-Type": "application/json", "Vary": "Origin" };

function corsHeaders(req: Request) {
  const requestOrigin = req.headers.get("Origin");
  const allowedOrigins = (Deno.env.get("APP_ORIGIN") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const isAllowed = !requestOrigin || allowedOrigins.length === 0 || allowedOrigins.includes(requestOrigin);

  return {
    ...jsonHeaders,
    ...(requestOrigin && isAllowed ? { "Access-Control-Allow-Origin": requestOrigin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
  };
}

async function matchesSecret(value: string, expected: string) {
  const encoder = new TextEncoder();
  const [given, stored] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(value)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const a = new Uint8Array(given);
  const b = new Uint8Array(stored);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });

  try {
    const accessCode = Deno.env.get("DEVELOPER_ACCESS_CODE");
    const developerEmail = Deno.env.get("DEVELOPER_ACCOUNT_EMAIL");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!accessCode || !developerEmail || !supabaseUrl || !serviceRoleKey) {
      console.error("developer-auth is missing required server configuration");
      return new Response(JSON.stringify({ error: "Developer access is not configured." }), { status: 503, headers });
    }

    const body = await req.json() as { code?: unknown };
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("cf-connecting-ip") || "unknown";
    const client = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: existingAttempt, error: attemptError } = await client
      .from("developer_access_attempts")
      .select("failed_attempts, locked_until")
      .eq("ip_address", ip)
      .maybeSingle();
    if (attemptError) throw attemptError;
    if (existingAttempt?.locked_until && new Date(existingAttempt.locked_until) > new Date()) {
      return new Response(JSON.stringify({ error: "Too many attempts. Try again later." }), { status: 429, headers });
    }

    if (!code || !(await matchesSecret(code, accessCode))) {
      const failures = Number(existingAttempt?.failed_attempts || 0) + 1;
      const lockedUntil = failures >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      const { error: rateError } = await client.from("developer_access_attempts").upsert({
        ip_address: ip,
        failed_attempts: failures,
        locked_until: lockedUntil,
        updated_at: new Date().toISOString(),
      });
      if (rateError) throw rateError;
      return new Response(JSON.stringify({ error: lockedUntil ? "Too many attempts. Try again in 15 minutes." : "Invalid access code." }), { status: 401, headers });
    }

    const { data: userData, error: userError } = await client.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (userError) throw userError;
    let developerUser = userData.users.find((user) => user.email?.toLowerCase() === developerEmail.toLowerCase());
    if (!developerUser) {
      const { data, error } = await client.auth.admin.createUser({ email: developerEmail, email_confirm: true, user_metadata: { full_name: "Developer" } });
      if (error || !data.user) throw error || new Error("Could not provision the developer account");
      developerUser = data.user;
    }

    const { data: staff, error: staffError } = await client.from("staff").select("id, role, is_active").eq("id", developerUser.id).maybeSingle();
    if (staffError) throw staffError;
    if (!staff) {
      const { error } = await client.from("staff").insert({
        id: developerUser.id,
        email: developerEmail,
        full_name: "Developer",
        role: "developer",
        is_active: true,
      });
      if (error) throw error;
    } else if (staff.role !== "developer" || !staff.is_active) {
      console.error("Developer account has an invalid staff role", { id: staff.id, role: staff.role, is_active: staff.is_active });
      return new Response(JSON.stringify({ error: "Developer account is not authorized. Contact the store owner." }), { status: 403, headers });
    }

    const { data: linkData, error: linkError } = await client.auth.admin.generateLink({
      type: "magiclink",
      email: developerEmail,
    });
    if (linkError || !linkData.properties.hashed_token) throw linkError || new Error("Could not start the developer session");

    const { error: resetError } = await client.from("developer_access_attempts").upsert({
      ip_address: ip,
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    });
    if (resetError) throw resetError;
    const { error: auditError } = await client.from("audit_log").insert({ actor: developerEmail, action: "developer_access_granted", entity: "developer_session", severity: "info" });
    if (auditError) console.error("Failed to record developer access", auditError);

    return new Response(JSON.stringify({ token_hash: linkData.properties.hashed_token }), { status: 200, headers });
  } catch (error) {
    console.error("developer-auth failed", error);
    return new Response(JSON.stringify({ error: "Unable to authenticate developer access." }), { status: 500, headers });
  }
});
