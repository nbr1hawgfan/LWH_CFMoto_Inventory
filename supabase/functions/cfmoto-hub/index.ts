/* CFMOTO HUB - Ask, Models, Calendar, Bay map and load securement sign-offs for the CFMOTO app.
   Sign-in stays on customer-app-v3; this uses the same sessions and only ever serves CFMOTO.
   Signed in, POST JSON { action, token, ... }
     data             units on hand, saved in / out history, dock bookings, bay layout
     note             { kind: ask|miss, what }  keeps the question under the person's name (Users > Recent activity)
     layout_save      LWH / admin: { layout }
     training         the video; LWH / admin also get the sign-offs and the no-PIN link key
     training_save    LWH / admin: { training: { title, url, minutes } }
     training_key     LWH / admin: replaces the no-PIN link
     training_sign    { person, company, role, signature, watched_pct, client_id }
     training_remove  admin: { id }
   No PIN, POST JSON { action, key, ... } with the key from the training link
     training_open       the video, nothing else
     training_sign_open  one signed form in; nothing can be read back
   verify_jwt = false: it does its own checks. */
import { createClient } from "npm:@supabase/supabase-js@2";

const C = "CFMOTO", FORM_NO = "VTTA 20261104", LINK_PER_HOUR = 120;
const ALLOWED = ["https://nbr1hawgfan.github.io", "https://cfmoto.logisticswarehouse.net", "http://localhost:8080", "http://127.0.0.1:5500"];
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
class UserError extends Error { status: number; constructor(m: string, s = 400) { super(m); this.status = s; } }

function reply(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Access-Control-Allow-Origin": origin && ALLOWED.includes(origin) ? origin : ALLOWED[0], "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type", "Vary": "Origin", "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function sha256Hex(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
type Session = { name: string; role: string };
async function session(token: string): Promise<Session | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data } = await db.from("cust_app_sessions").select("expires_at, customer_code, cust_app_users!inner(name, role, active, customer_code)")
    .eq("token_hash", await sha256Hex(token)).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const u = (data as any)?.cust_app_users;
  if (!data || !u?.active || data.customer_code !== C || u.customer_code !== C || new Date(data.expires_at) < new Date()) return null;
  return { name: u.name, role: u.role };
}
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const log = (name: string, action: string) => db.from("cust_app_access_log").insert({ customer_code: C, user_name: name, action: action.slice(0, 300) });
async function settings() {
  const { data, error } = await db.from("cust_hub_settings").select("layout, training, link_key").eq("customer", C).single();
  if (error) throw error; return data;
}
async function save(patch: Record<string, unknown>, by: string) {
  const { error } = await db.from("cust_hub_settings").update({ ...patch, updated_by: by, updated_at: new Date().toISOString() }).eq("customer", C);
  if (error) throw error;
}
const newKey = () => crypto.randomUUID().replace(/-/g, "");

// deno-lint-ignore no-explicit-any
async function sign(b: any, via: string) {
  const st = await settings();
  if (!st.training?.url) throw new UserError("The training video hasn't been added yet.");
  const person = text(b.person, 80), company = text(b.company, 80), role = text(b.role, 60), signature = String(b.signature ?? "");
  if (!/\S+\s+\S+/.test(person)) throw new UserError("Enter your first and last name.");
  if (!company || !role) throw new UserError("Enter your company and role.");
  if (signature.length > 190000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]{100,}$/.test(signature)) throw new UserError("Sign in the box, then try again.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(b.client_id))) throw new UserError("Refresh the page and try again.");
  const back = "id, person, company, role, signed_date, created_at, watched_pct";
  if (via === "link") {
    const { count } = await db.from("cust_training_signoffs").select("id", { count: "exact", head: true }).eq("customer", C).eq("via", "link").gte("created_at", new Date(Date.now() - 3600000).toISOString());
    if ((count ?? 0) >= LINK_PER_HOUR) throw new UserError("Too many forms were sent in the last hour. Try again later.", 429);
  }
  const { data, error } = await db.from("cust_training_signoffs").insert({ customer: C, client_id: b.client_id, person, company, role, signature, form_no: FORM_NO,
    video: st.training, watched_pct: Number(b.watched_pct) === 100 ? 100 : null, via }).select(back).single();
  if (error?.code === "23505") {
    const { data: old, error: e2 } = await db.from("cust_training_signoffs").select(back).eq("client_id", b.client_id).single();
    if (e2) throw e2; return old;
  }
  if (error) throw error;
  await log(via === "link" ? person : via, `Signed load securement training${via === "link" ? " (training link)" : ` for ${person}`}`);
  return data;
}

// deno-lint-ignore no-explicit-any
async function handle(b: any, s: Session) {
  const staff = s.role === "lwh" || s.role === "admin", need = (ok: boolean) => { if (!ok) throw new UserError("Your sign-in can't change this.", 403); };
  switch (b.action) {
    case "data": { const { data, error } = await db.rpc("cust_hub_data", { p_customer: C }); if (error) throw error; return data; }
    case "note": {
      const what = text(b.what, 160); if (!what || !["ask", "miss"].includes(b.kind)) throw new UserError("Nothing to record.");
      await log(s.name, (b.kind === "miss" ? "Asked, not understood: " : "Asked: ") + what); return { ok: true };
    }
    case "layout_save": {
      need(staff); const l = b.layout ?? {}, rows = (Array.isArray(l.rows) ? l.rows : []).slice(0, 40)
        // deno-lint-ignore no-explicit-any
        .map((r: any) => ({ name: text(r?.name, 8).toUpperCase(), bays: Math.floor(Number(r?.bays)), cap: Math.floor(Number(r?.cap)) }));
      if (!rows.length || rows.some((r: { name: string; bays: number; cap: number }) => !/^[A-Z0-9-]{1,8}$/.test(r.name) || !(r.bays > 0 && r.bays < 100) || !(r.cap > 0 && r.cap < 100))) throw new UserError("Give each aisle a short name, 1 to 99 bays, and 1 to 99 units per bay.");
      const layout = { name: text(l.name, 40) || "Zero Street", wh: text(l.wh, 12).toUpperCase(), doors: Math.max(0, Math.min(60, Math.floor(Number(l.doors) || 0))), rows };
      await save({ layout }, s.name); await log(s.name, `Changed the ${layout.name} bay layout`); return { layout };
    }
    case "training": {
      const st = await settings(); if (!staff) return { training: st.training };
      const { data, error } = await db.from("cust_training_signoffs").select("id, person, company, role, signature, signed_date, created_at, watched_pct").eq("customer", C).is("removed_at", null).order("created_at", { ascending: false }).limit(2000);
      if (error) throw error; return { training: st.training, link_key: st.link_key, signoffs: data };
    }
    case "training_save": {
      need(staff); const t = b.training ?? {}, url = String(t.url ?? "").trim().slice(0, 1000);
      if (url && !/^https:\/\/[^\s"'<>]+$/.test(url)) throw new UserError("Check the link. It should start with https://");
      const training = { title: text(t.title, 120), url, minutes: Math.max(0, Math.min(180, Number(t.minutes) || 0)) || null };
      await save({ training }, s.name); await log(s.name, "Changed the training video"); return { training, link_key: (await settings()).link_key };
    }
    case "training_key": { need(staff); const link_key = newKey(); await save({ link_key }, s.name); await log(s.name, "Made a new training link"); return { link_key }; }
    case "training_sign": return await sign(b, s.name);
    case "training_remove": {
      need(s.role === "admin"); const id = Number(b.id); if (!Number.isSafeInteger(id)) throw new UserError("That form was not found.");
      const { data, error } = await db.from("cust_training_signoffs").update({ removed_at: new Date().toISOString(), removed_by: s.name }).eq("customer", C).eq("id", id).is("removed_at", null).select("person");
      if (error) throw error; if (!data?.length) throw new UserError("That form was not found.", 404);
      await log(s.name, `Removed the training form for ${data[0].person}`); return { ok: true };
    }
  }
  throw new UserError("Unknown action");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return reply("ok", 200, origin);
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, origin);
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action === "training_open" || b.action === "training_sign_open") {
      const key = String(b.key ?? ""), st = await settings();
      if (!/^[0-9a-f]{32}$/.test(key) || key !== st.link_key) throw new UserError("This training link is no longer active. Ask your supervisor for the new one.", 403);
      return reply(b.action === "training_open" ? { training: st.training } : await sign(b, "link"), 200, origin);
    }
    const s = await session(String(b.token ?? ""));
    if (!s) return reply({ error: "SESSION_EXPIRED" }, 401, origin);
    return reply(await handle(b, s), 200, origin);
  } catch (e) {
    if (e instanceof UserError) return reply({ error: e.message }, e.status, origin);
    console.error(e); return reply({ error: "Something went wrong. Please try again." }, 500, origin);
  }
});
