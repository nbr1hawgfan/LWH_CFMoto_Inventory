/* CFMOTO MOBILE - extras for the phone version (m/). Sign-in stays on customer-app-v3; this uses the same sessions and only ever serves CFMOTO.
   POST JSON { action, token }
     stay   keeps this sign-in good for 30 days from now -> { until }. Changing or turning off the person's PIN from another login still ends it.
   verify_jwt = false: it checks the session itself. */
import { createClient } from "npm:@supabase/supabase-js@2";

const C = "CFMOTO", STAY_DAYS = 30;
const ALLOWED = ["https://cfmoto.logisticswarehouse.net", "https://nbr1hawgfan.github.io", "http://localhost:8080", "http://127.0.0.1:5500"];
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

function reply(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Access-Control-Allow-Origin": origin && ALLOWED.includes(origin) ? origin : ALLOWED[0], "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type", "Vary": "Origin", "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function sha256Hex(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return reply("ok", 200, origin);
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, origin);
  try {
    const b = await req.json().catch(() => ({})), token = String(b.token ?? "");
    if (!/^[0-9a-f]{64}$/.test(token)) return reply({ error: "SESSION_EXPIRED" }, 401, origin);
    const hash = await sha256Hex(token);
    const { data, error } = await db.from("cust_app_sessions").select("expires_at, customer_code, cust_app_users!inner(name, active, customer_code)").eq("token_hash", hash).maybeSingle();
    if (error) throw error;
    // deno-lint-ignore no-explicit-any
    const u = (data as any)?.cust_app_users;
    if (!data || !u?.active || data.customer_code !== C || u.customer_code !== C || new Date(data.expires_at) < new Date()) return reply({ error: "SESSION_EXPIRED" }, 401, origin);
    if (b.action !== "stay") return reply({ error: "Unknown action" }, 400, origin);
    const until = new Date(Date.now() + STAY_DAYS * 86400000).toISOString(), first = new Date(data.expires_at).getTime() - Date.now() < 86400000;
    // only a session that is still good: a sign-out that lands at the same moment wins
    const { data: done, error: e2 } = await db.from("cust_app_sessions").update({ expires_at: until }).eq("token_hash", hash).gt("expires_at", new Date().toISOString()).select("expires_at");
    if (e2) throw e2;
    if (!done?.length) return reply({ error: "SESSION_EXPIRED" }, 401, origin);
    if (first) await db.from("cust_app_access_log").insert({ customer_code: C, user_name: u.name, action: `Stayed signed in on a phone (${STAY_DAYS} days)` });
    return reply({ until }, 200, origin);
  } catch (e) {
    console.error(e); return reply({ error: "Something went wrong. Please try again." }, 500, origin);
  }
});

