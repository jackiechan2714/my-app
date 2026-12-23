// Public unsubscribe link used in every update email. Deploy with --no-verify-jwt.
// Needs secrets: UNSUB_SECRET, APP_URL
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const env = (k: string) => Deno.env.get(k) ?? "";
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

async function sign(email: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("UNSUB_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const email = (u.searchParams.get("e") ?? "").toLowerCase().slice(0, 200);
  const token = u.searchParams.get("t") ?? "";
  if (!env("UNSUB_SECRET") || !email || !same(token, await sign(email))) return new Response("This unsubscribe link is not valid.", { status: 400 });
  await sb.from("email_unsubscribes").upsert({ email });
  await sb.from("subscribers").delete().eq("email", email);
  if (req.method === "POST") return new Response("Unsubscribed", { status: 200 }); // one-click from mail apps
  return Response.redirect(`${env("APP_URL")}?unsubscribed=1`, 302);
});
