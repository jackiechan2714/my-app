// Emails everyone who opted in when a new row is added to app_updates.
// Triggered by a Database Webhook (INSERT on app_updates). Needs these secrets:
// RESEND_API_KEY, FROM_EMAIL, APP_URL, HOOK_SECRET, UNSUB_SECRET
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const env = (k: string) => Deno.env.get(k) ?? "";
const SB_URL = env("SUPABASE_URL"), SERVICE = env("SUPABASE_SERVICE_ROLE_KEY");
const RESEND_KEY = env("RESEND_API_KEY"), FROM = env("FROM_EMAIL"), APP_URL = env("APP_URL");
const HOOK_SECRET = env("HOOK_SECRET"), UNSUB_SECRET = env("UNSUB_SECRET");
const sb = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const esc = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sign(email: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(UNSUB_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!HOOK_SECRET || req.headers.get("x-hook-secret") !== HOOK_SECRET) return new Response("Unauthorized", { status: 401 });
  if (!RESEND_KEY || !FROM || !APP_URL || !UNSUB_SECRET) return new Response("Missing secrets", { status: 500 });

  let body: any = {};
  try { body = await req.json(); } catch { /* manual call with no body */ }
  const id = body?.record?.id;
  const base = sb.from("app_updates").select("*");
  const { data: upd } = id
    ? await base.eq("id", id).maybeSingle()
    : await base.is("emailed_at", null).order("released_at", { ascending: false }).limit(1).maybeSingle();
  if (!upd) return Response.json({ ok: false, error: "No update found" }, { status: 404 });
  if (upd.emailed_at) return Response.json({ ok: true, skipped: "Already emailed" });

  // Who gets the email: opted-in subscribers + account holders who ticked the box, minus unsubscribes.
  const emails = new Set<string>();
  const { data: subs } = await sb.from("subscribers").select("email");
  subs?.forEach((r: any) => emails.add(String(r.email).toLowerCase()));
  for (let page = 1; ; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) if (u.email && u.user_metadata?.email_updates === true) emails.add(u.email.toLowerCase());
    if (data.users.length < 1000) break;
  }
  const { data: out } = await sb.from("email_unsubscribes").select("email");
  out?.forEach((r: any) => emails.delete(String(r.email).toLowerCase()));
  const list = [...emails];

  const notes: string[] = Array.isArray(upd.notes) ? upd.notes : [];
  const subject = `Crumple ${upd.version}: ${upd.title}`;
  let sent = 0, failed = 0;

  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const payload = await Promise.all(chunk.map(async (to) => {
      const link = `${SB_URL}/functions/v1/unsubscribe?e=${encodeURIComponent(to)}&t=${await sign(to)}`;
      return {
        from: FROM, to: [to], subject,
        html: `<div style="font-family:system-ui,sans-serif;max-width:520px"><h2>${esc(upd.title)} <small>(v${esc(upd.version)})</small></h2><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><p><a href="${esc(APP_URL)}">Open Crumple 3D</a></p><hr><p style="color:#666;font-size:12px">You are getting this because you asked for update emails. <a href="${esc(link)}">Unsubscribe</a></p></div>`,
        text: `${upd.title} (v${upd.version})\n\n${notes.map((n) => "- " + n).join("\n")}\n\nOpen the game: ${APP_URL}\n\nUnsubscribe: ${link}`,
        headers: { "List-Unsubscribe": `<${link}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      };
    }));
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `update-${upd.id}-batch-${i / 100}` },
      body: JSON.stringify(payload),
    });
    if (res.ok) sent += chunk.length; else failed += chunk.length;
    await sleep(600); // stay under Resend's rate limit
  }

  // Only mark as emailed when everything went out, so a retry can finish the job safely.
  if (failed === 0) await sb.from("app_updates").update({ emailed_at: new Date().toISOString() }).eq("id", upd.id);
  return Response.json({ ok: failed === 0, recipients: list.length, sent, failed });
});
