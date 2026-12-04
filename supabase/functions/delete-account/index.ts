// BandTime Phase 1 Edge Function: delete-account
// Enforces PRD §2 & §4: blocks deletion if user still owns any active band;
// otherwise revokes memberships, anonymizes/purges PII, removes avatar files, and deletes auth.users row.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Block deletion if caller owns any active band (PRD §2 / AC-21)
    const { data: ownedBands, error: ownedErr } = await adminClient
      .from("band_members")
      .select("band_id, bands!inner(id, name, deleted_at)")
      .eq("user_id", user.id)
      .eq("role", "owner")
      .eq("status", "active")
      .is("bands.deleted_at", null);

    if (ownedErr) throw ownedErr;

    if (ownedBands && ownedBands.length > 0) {
      return new Response(
        JSON.stringify({
          error: "Transfer ownership or delete every band you own before deleting your account.",
          owned_bands: ownedBands.map((b) => b.bands),
        }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Leave all remaining active bands cleanly via user client
    const { data: otherBands } = await adminClient
      .from("band_members")
      .select("band_id")
      .eq("user_id", user.id)
      .eq("status", "active");

    for (const row of otherBands ?? []) {
      await userClient.rpc("leave_band", { p_band_id: row.band_id });
    }

    // Clean up private avatar files
    const { data: avatarFiles } = await adminClient.storage.from("avatars").list(user.id);
    if (avatarFiles && avatarFiles.length > 0) {
      await adminClient.storage
        .from("avatars")
        .remove(avatarFiles.map((f) => `${user.id}/${f.name}`));
    }

    // Delete auth.users row (cascades profiles, user_private_contacts, user_preferences, user_privacy_settings)
    const { error: delErr } = await adminClient.auth.admin.deleteUser(user.id);
    if (delErr) throw delErr;

    return new Response(JSON.stringify({ deleted: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Account deletion failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
