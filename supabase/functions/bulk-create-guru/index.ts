//@ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { gurus } = await req.json();

    for (let i = 0; i < gurus.length; i++) {
      const g = gurus[i];
      const identifier = g.nip ? g.nip.replace(/\s+/g, "") : `guru${Date.now()}${i + 1}`;
      const email = `${identifier}@guru.erapor.local`;
      const password = g.nip && g.nip.length >= 6 ? g.nip : "GuruPondok123!";

      const { data: userData, error: userErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { role: "guru", nama_lengkap: g.nama_lengkap },
      });

      if (userErr) throw userErr;

      const { error: profileErr } = await supabaseAdmin.from("guru_profiles").upsert({
        id: userData.user.id,
        nip: g.nip,
        nama_lengkap: g.nama_lengkap,
        nama_arab: g.nama_arab,
        no_hp: g.no_hp,
      });

      if (profileErr) throw profileErr;
    }

    return new Response(JSON.stringify({ success: true, count: gurus.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      }
    );
  }
});