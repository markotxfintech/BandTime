// BandTime Phase 1 Edge Function: send-invite-email
// Sends a BandTime email invitation via Custom SMTP / Resend API using server-side secret only.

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

    const { band_id, email, expires_in_days = 7 } = await req.json();
    if (!band_id || !email) {
      return new Response(JSON.stringify({ error: "band_id and email are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    // Server-side RBAC check happens inside create_band_invitation RPC
    const { data: invRows, error: invErr } = await supabase.rpc("create_band_invitation", {
      p_band_id: band_id,
      p_type: "email",
      p_email: email,
      p_max_uses: 1,
      p_expires_in_days: expires_in_days,
    });
    if (invErr) {
      return new Response(JSON.stringify({ error: invErr.message }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const created = Array.isArray(invRows) ? invRows[0] : invRows;
    const { data: band } = await supabase.from("bands").select("name").eq("id", band_id).single();
    const joinUrl = `${Deno.env.get("BANDTIME_APP_LINK_BASE") ?? "bandtime://join"}?token=${created.raw_token}`;

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (resendKey) {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: Deno.env.get("BANDTIME_FROM_EMAIL") ?? "BandTime <invites@bandtime.app>",
          to: [email],
          subject: `You're invited to join ${band?.name ?? "a band"} on BandTime`,
          text: `You have been invited to join ${band?.name ?? "a band"} on BandTime.\n\nOpen this link to accept (expires ${created.expires_at}):\n${joinUrl}\n\nPlan less. Play more.`,
        }),
      });
      if (!emailRes.ok) {
        const body = await emailRes.text();
        return new Response(JSON.stringify({ error: "Email delivery failed", detail: body }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    return new Response(
      JSON.stringify({
        invitation_id: created.invitation_id,
        expires_at: created.expires_at,
        email_sent: Boolean(resendKey),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Invite failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
