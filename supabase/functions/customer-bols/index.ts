/*===========================================================
  CUSTOMER SIGNED BOLs - Edge Function for the Signed BOLs tab.
  Uses the same sign-in as customer-app-v3 (cust_app_sessions); the
  session decides the customer, so nobody can ask for another
  customer's paperwork. Kept separate so BOL changes never touch the
  live inventory backend or the dock photos.

  POST JSON { action, token, ... }
    status    { }                          -> { on, staff, review? }
    list      { query, from, to, direction, missing }
    refs      { from, to }                 -> Bill-To Refs that have a BOL
    open      { id, download }             -> 10-minute link to one file
    upload    LWH: { ref, name, type }     -> signed upload link
    uploaded  LWH: { ref, name, path, replace }
    assign    LWH: { key, ref }            -> load for a misnamed scan (blank ref = ignore)
  Who sees it: cust_bol_settings.enabled (everyone) or .preview (names).
  verify_jwt = false: it does its own auth.
===========================================================*/
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://nbr1hawgfan.github.io", "https://cfmoto.logisticswarehouse.net", "http://localhost:8080", "http://127.0.0.1:5500"];
const BUCKET = "cust-bols";
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

class UserError extends Error {
  status: number;
  constructor(msg: string, status = 400) { super(msg); this.status = status; }
}
function cors(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" };
}
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function sha256Hex(t: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
// deno-lint-ignore no-explicit-any
async function rpc(fn: string, args: Record<string, unknown>): Promise<any> {
  const { data, error } = await db.rpc(fn, args);
  if (error) { if (error.code === "P0001") throw new UserError(error.message); throw error; }
  return data;
}
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const isoDate = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

type Session = { name: string; customer: string; staff: boolean; on: boolean };
async function session(token: string): Promise<Session | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data } = await db.from("cust_app_sessions")
    .select("expires_at, customer_code, cust_app_users!inner(name, role, active, customer_code)")
    .eq("token_hash", await sha256Hex(token)).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const u = (data as any)?.cust_app_users;
  if (!data || !u?.active || u.customer_code !== data.customer_code || new Date(data.expires_at) < new Date()) return null;
  const { data: cfg } = await db.from("cust_bol_settings").select("enabled, preview, hide_review").eq("customer", data.customer_code).maybeSingle();
  return {
    name: u.name, customer: data.customer_code,
    on: !!cfg && (cfg.enabled || (cfg.preview ?? []).includes(u.name)),
    staff: (u.role === "lwh" || u.role === "admin") && !(cfg?.hide_review ?? []).includes(u.name),
  };
}
const log = (s: Session, action: string) =>
  db.from("cust_app_access_log").insert({ customer_code: s.customer, user_name: s.name, action: action.slice(0, 300) });

// deno-lint-ignore no-explicit-any
async function handle(action: string, b: any, s: Session) {
  const C = s.customer;
  if (action === "status") return { on: s.on, staff: s.on && s.staff, review: s.on && s.staff ? await rpc("cust_bol_review", { p_customer: C }) : null };
  if (!s.on) throw new UserError("Signed BOLs are not turned on for this app.", 403);

  switch (action) {
    case "list": {
      const q = text(b.query, 4000), from = isoDate(b.from), to = isoDate(b.to);
      if (!q && (!from || !to)) throw new UserError("Choose a valid date range.");
      if (q && q.length < 3) throw new UserError("Type at least 3 characters.");
      return await rpc("cust_bol_list", { p_customer: C, p_query: q, p_from: from, p_to: to,
        p_dir: ["Inbound", "Outbound"].includes(b.direction) ? b.direction : "ALL", p_staff: s.staff, p_missing: s.staff && b.missing === true });
    }
    case "refs": {
      const from = isoDate(b.from), to = isoDate(b.to);
      return { refs: from && to ? await rpc("cust_bol_refs", { p_customer: C, p_from: from, p_to: to }) : [] };
    }
    case "open": {
      const id = String(b.id ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new UserError("That BOL was not found.", 404);
      const { data: f } = await db.from("cust_bols").select("path, ref, file_name").eq("id", id).eq("customer", C).is("removed_at", null).maybeSingle();
      if (!f) throw new UserError("That BOL was not found.", 404);
      const ext = f.path.split(".").pop();
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(f.path, 600, b.download === true ? { download: `BOL ${f.ref}.${ext}` } : undefined);
      if (error) throw error;
      await log(s, `Opened signed BOL ${f.ref}`);
      return { url: data.signedUrl };
    }
  }

  if (!s.staff) throw new UserError("Only LWH users can change signed BOLs.", 403);
  switch (action) {
    case "upload": {
      const ext = TYPES[String(b.type)];
      if (!ext) throw new UserError("Pick a PDF, JPG or PNG file.");
      const { data: load } = await db.from("cust_unit_events").select("bill_to_ref").eq("customer", C).eq("bill_to_ref", text(b.ref, 60)).limit(1).maybeSingle();
      if (!load) throw new UserError(`No load has the number ${text(b.ref, 60)}.`);
      const r = await rpc("cust_bol_review", { p_customer: C });
      if (Number(r.storage_gb) >= Number(r.max_gb)) throw new UserError("BOL storage is paused to keep room for dock photos. Contact Tim Jennings.");
      const path = `${C}/app/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return { path, url: data.signedUrl };
    }
    case "uploaded": {
      const path = text(b.path, 200);
      if (!path.startsWith(`${C}/app/`)) throw new UserError("That file was not found.");
      const r = await rpc("cust_bol_done", { p_customer: C, p_ref: text(b.ref, 60), p_name: text(b.name, 160) || "Upload", p_path: path, p_scanned: null, p_user: s.name, p_replace: b.replace === true });
      await log(s, `${b.replace === true ? "Replaced" : "Added"} signed BOL ${r.ref}`);
      return r;
    }
    case "assign": {
      const r = await rpc("cust_bol_assign", { p_customer: C, p_key: text(b.key, 200), p_ref: text(b.ref, 60), p_user: s.name });
      await log(s, r.ref ? `Matched scan ${text(b.key, 80)} to ${r.ref}` : `Ignored scan ${text(b.key, 80)}`);
      return r;
    }
  }
  throw new UserError("Unknown action");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
  try {
    const body = await req.json().catch(() => ({}));
    const s = await session(String(body.token ?? ""));
    if (!s) return json({ error: "SESSION_EXPIRED" }, 401, origin);
    return json(await handle(String(body.action ?? ""), body, s), 200, origin);
  } catch (err) {
    if (err instanceof UserError) return json({ error: err.message }, err.status, origin);
    console.error(err);
    return json({ error: "Something went wrong. Please try again." }, 500, origin);
  }
});
