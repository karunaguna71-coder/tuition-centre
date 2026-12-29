// Emails someone an invitation to set a password, and gives them the right role.
import { caller, cors, db, json } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const me = await caller(req);
  if (!me || !["manager", "admin"].includes(me.role)) return json({ error: "Not allowed" }, 403);
  const { role, email, full_name, person_id } = await req.json();

  const table = role === "student" ? "students" : role === "lecturer" ? "lecturers" : null;
  let name = full_name, to = email;
  if (table) {
    const { data: p } = await db.from(table).select("full_name, email, profile_id").eq("id", person_id).maybeSingle();
    if (!p) return json({ error: "Person not found" }, 404);
    if (p.profile_id) return json({ error: "This person already has a login" }, 400);
    if (!p.email) return json({ error: "Add an email address first" }, 400);
    name = p.full_name; to = p.email;
  } else {
    if (me.role !== "manager") return json({ error: "Only a manager can add staff" }, 403);
    if (!["manager", "admin", "receptionist", "accounts"].includes(role) || !name || !to) return json({ error: "Enter a name, email and role" }, 400);
  }

  const { data, error } = await db.auth.admin.inviteUserByEmail(to, { redirectTo: Deno.env.get("SITE_URL") });
  if (error) return json({ error: error.message }, 400);
  const { error: e1 } = await db.from("profiles").insert({ id: data.user.id, role, full_name: name, email: to });
  const { error: e2 } = !e1 && table ? await db.from(table).update({ profile_id: data.user.id }).eq("id", person_id) : { error: null };
  if (e1 || e2) {
    await db.auth.admin.deleteUser(data.user.id); // leave nothing half-made
    return json({ error: (e1 ?? e2)!.message }, 500);
  }
  return json({ ok: true });
});
