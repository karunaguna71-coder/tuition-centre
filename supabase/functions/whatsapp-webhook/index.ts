// Receives WhatsApp replies and delivery updates from Meta. Every request must carry Meta's signature.
import { db, same } from "../_shared/common.ts";

const secret = Deno.env.get("WHATSAPP_APP_SECRET") ?? "";
const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";

async function signed(raw: string, header: string) {
  if (!secret) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  return same("sha256=" + [...mac].map((b) => b.toString(16).padStart(2, "0")).join(""), header);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const good = verifyToken && same(url.searchParams.get("hub.verify_token") ?? "", verifyToken);
    return good ? new Response(url.searchParams.get("hub.challenge")) : new Response("Forbidden", { status: 403 });
  }
  const raw = await req.text();
  if (!(await signed(raw, req.headers.get("x-hub-signature-256") ?? ""))) return new Response("Forbidden", { status: 403 });

  for (const entry of JSON.parse(raw).entry ?? []) for (const change of entry.changes ?? []) {
    const v = change.value ?? {};
    for (const m of v.messages ?? []) {
      const phone = "+" + m.from;
      const { data: s } = await db.from("students").select("id").eq("phone", phone).limit(1);
      const { data: l } = s?.length ? { data: null } : await db.from("lecturers").select("id").eq("phone", phone).limit(1);
      const { error } = await db.from("messages").insert({
        direction: "in", channel: "whatsapp", address: phone, status: "received", provider_id: m.id,
        student_id: s?.[0]?.id ?? null, lecturer_id: l?.[0]?.id ?? null, created_by: null,
        body: (m.text?.body ?? `[${m.type} received, open WhatsApp to view]`).slice(0, 4000),
      });
      if (error && error.code !== "23505") return new Response(error.message, { status: 500 }); // 23505: Meta retried
    }
    for (const st of v.statuses ?? []) {
      if (!["delivered", "read", "failed"].includes(st.status)) continue;
      const from = st.status === "read" ? ["sent", "delivered"] : ["sent"]; // updates can arrive out of order
      await db.from("messages").update({ status: st.status, error: st.errors?.[0]?.title ?? null })
        .eq("provider_id", st.id).in("status", from);
    }
  }
  return new Response("ok");
});
