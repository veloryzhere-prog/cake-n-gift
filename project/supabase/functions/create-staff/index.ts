import { createClient } from "@supabase/supabase-js";
import { hasPermission } from "../_shared/permissions.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Create a service-role client to create auth users
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Get the caller's JWT from the Authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    // Verify the caller through Auth and the database-enforced RBAC contract.
    const { data: caller } = await userClient.auth.getUser(token);
    if (!caller?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let canInvite = false;
    try {
      canInvite = await hasPermission(userClient, "staff.invite");
    } catch (permissionError) {
      console.error("Staff invitation permission check failed", permissionError);
      return new Response(JSON.stringify({ error: "Staff access permissions are unavailable. Try again after access configuration is restored." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!canInvite) {
      return new Response(JSON.stringify({ error: "Only authorized administrators can create staff" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json() as Record<string, unknown>;
    let { email, password, full_name, phone, role, vehicle } = body as any;

    // Normalize role inputs and restrict allowed roles
    const ALLOWED_ROLES = ['admin', 'delivery', 'manager', 'staff', 'billing'];
    if (typeof role === 'string') {
      role = role.toLowerCase().trim();
      // Map common aliases
      if (role === 'delivery_boy' || role === 'delivery_bpartner' || role === 'delivery_partner') role = 'delivery';
      if (role === 'billing_staff' || role === 'billingstaff') role = 'billing';
    }

    if (!email || !password || !full_name || !role) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return new Response(JSON.stringify({ error: "Invalid role" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // Legacy role `admin` maps to the protected `owner` access role.
    // Only an existing owner may create another owner account.
    if (role === 'admin') {
      let canAssignOwner = false;
      try {
        canAssignOwner = await hasPermission(userClient, "staff.owner.assign");
      } catch (permissionError) {
        console.error("Owner assignment permission check failed", permissionError);
        return new Response(JSON.stringify({ error: "Owner assignment permissions are unavailable." }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!canAssignOwner) {
        return new Response(JSON.stringify({ error: "Only the business owner can create another owner account." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }
    if (typeof password !== 'string' || password.length < 6) {
      return new Response(JSON.stringify({ error: "Password must be at least 6 characters." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    email = String(email).trim().toLowerCase();
    full_name = String(full_name).trim();

    // Create the auth user
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name, phone },
    });

    if (createError) {
      return new Response(JSON.stringify({ error: createError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Insert the staff row
    const { error: insertError } = await adminClient.from("staff").insert({
      id: newUser.user.id,
      email,
      full_name,
      phone: phone || null,
      role,
      vehicle: vehicle || null,
      is_active: true,
    });

    if (insertError) {
      // Clean up the created auth user if staff insert fails
      await adminClient.auth.admin.deleteUser(newUser.user.id);
      return new Response(JSON.stringify({ error: insertError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Audit log
    await adminClient.from('audit_log').insert({
      actor: caller.user.email,
      action: 'create_staff',
      entity: 'staff',
      entity_id: newUser.user.id,
      previous_value: null,
      new_value: { id: newUser.user.id, email, full_name, role },
      severity: 'info',
    });

    const { data: createdStaff, error: selectError } = await adminClient.from("staff").select("*").eq("id", newUser.user.id).single();
    if (selectError || !createdStaff) console.error("Staff user created but re-read failed", selectError);

    return new Response(
      JSON.stringify({ success: true, staff: createdStaff || { id: newUser.user.id, email, full_name, role } }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err) || "Internal error";
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
