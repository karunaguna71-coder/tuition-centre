// Sends queued messages. Called by the website ({ ids }) and by the daily schedule (x-cron-secret).
import { caller, cors, db, json, same } from "../_shared/common.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const centre = () => env("CENTRE_NAME") || "the tuition centre";

async function sendEmail(m: any): Promise<string> {
  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM")) throw new Error("Email sending is not set up yet");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json", "Idempotency-Key": m.id },
    body: JSON.stringify({
      from: env("EMAIL_FROM"), to: [m.address], subject: m.subject || `Message from ${centre()}`, text: m.body,
      ...(env("EMAIL_REPLY_TO") ? { reply_to: env("EMAIL_REPLY_TO") } : {}),
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message ?? `Email service error ${r.status}`);
  return d.id;
}

async function sendWhatsApp(m: any): Promise<string> {
  if (!env("WHATSAPP_TOKEN") || !env("WHATSAPP_PHONE_ID")) throw new Error("WhatsApp sending is not set up yet");
  // Free text is allowed only within 24 hours of the person's last WhatsApp to the centre.
  // Outside that, Meta requires an approved template (see docs/MESSAGING.md).
  const since = new Date(Date.now() - 23.5 * 3600e3).toISOString();
  const { count } = await db.from("messages").select("id", { count: "exact", head: true })
    .eq("direction", "in").eq("channel", "whatsapp").eq("address", m.address).gte("created_at", since);
  const content = count
    ? { type: "text", text: { body: m.body } }
    : {
      type: "template",
      template: {
        name: env("WHATSAPP_TEMPLATE") || "centre_message",
        language: { code: env("WHATSAPP_TEMPLATE_LANG") || "en_GB" },
        components: [{ type: "body", parameters: [centre(), m.body.replace(/\s+/g, " ").slice(0, 900)].map((text) => ({ type: "text", text })) }],
      },
    };
  const r = await fetch(`https://graph.facebook.com/${env("WHATSAPP_API_VERSION") || "v26.0"}/${env("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: m.address.replace("+", ""), ...content }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error?.message ?? `WhatsApp error ${r.status}`);
  return d.messages[0].id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const cron = env("CRON_SECRET") !== "" && same(req.headers.get("x-cron-secret") ?? "", env("CRON_SECRET"));
  if (!cron) {
    const me = await caller(req);
    if (!me || !["manager", "admin", "receptionist", "accounts"].includes(me.role)) return json({ error: "Not allowed" }, 403);
  }
  const { ids } = await req.json().catch(() => ({ ids: null }));
  if (cron) {
    const { error } = await db.rpc("queue_fee_reminders");
    if (error) return json({ error: error.message }, 500);
  } else if (!Array.isArray(ids) || !ids.length || ids.length > 200) return json({ error: "Choose up to 200 messages" }, 400);

  // Claim the rows first, so two calls can never send the same message twice.
  let q = db.from("messages").update({ status: "sending" }).eq("direction", "out").eq("status", "queued")
    .gte("created_at", new Date(Date.now() - 24 * 3600e3).toISOString());
  if (!cron) q = q.in("id", ids);
  const { data: claimed, error } = await q.select();
  if (error) return json({ error: error.message }, 500);

  const result = { sent: 0, failed: 0 };
  for (const m of claimed) {
    try {
      const provider_id = m.channel === "email" ? await sendEmail(m) : await sendWhatsApp(m);
      await db.from("messages").update({ status: "sent", sent_at: new Date().toISOString(), provider_id, error: null }).eq("id", m.id);
      result.sent++;
    } catch (e) {
      await db.from("messages").update({ status: "failed", error: String((e as Error).message).slice(0, 300) }).eq("id", m.id);
      result.failed++;
    }
    await new Promise((r) => setTimeout(r, 250)); // stay under the email provider's rate limit
  }
  return json(result);
});
