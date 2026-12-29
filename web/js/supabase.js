// Talks to Supabase. demo.js offers the same functions with made-up data.
import { config } from './config.js';
import { today, addDays } from './logic.js';

const STAFF = ['students', 'lecturers', 'courses', 'classes', 'sessions', 'enrolments', 'invoices', 'payments', 'fee_followups', 'messages', 'message_templates'];
const TABLES = {
  manager: [...STAFF, 'attendance', 'lecturer_rates', 'work_logs', 'lecturer_payments', 'expenses', 'profiles', 'audit_log'],
  admin: [...STAFF, 'attendance', 'profiles'],
  receptionist: [...STAFF, 'attendance'],
  accounts: [...STAFF, 'lecturer_rates', 'work_logs', 'lecturer_payments', 'expenses'],
  lecturer: ['lecturers', 'courses', 'classes', 'sessions', 'attendance', 'lecturer_rates', 'work_logs', 'lecturer_payments', 'messages'],
  student: ['students', 'courses', 'classes', 'sessions', 'enrolments', 'attendance', 'invoices', 'payments', 'messages'],
};
export const ALL = [...new Set(Object.values(TABLES).flat())];
const ORDER = { attendance: ['session_id', 'student_id'], lecturer_rates: ['lecturer_id'], courses: ['code', 'id'] };
// Busy tables load recent history only; older records stay in the database.
const SINCE = { sessions: ['session_date', 180], attendance: ['marked_at', 180], messages: ['created_at', 90], work_logs: ['work_date', 400], audit_log: ['at', 14] };

export async function connect() {
  const firstVisit = /type=(invite|recovery)/.test(location.hash);
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(config.supabaseUrl, config.supabasePublishableKey);
  const need = ({ data, error }) => { if (error) throw new Error(friendly(error)); return data; };
  const friendly = (e) => /row-level security|permission denied/.test(e.message) ? 'Your role does not allow this.'
    : e.code === '23505' ? 'That already exists.' : e.message;
  async function all(table) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      let q = sb.from(table).select('*');
      if (SINCE[table]) q = q.gte(SINCE[table][0], addDays(today(), -SINCE[table][1]));
      for (const c of ORDER[table] || ['id']) q = q.order(c);
      const page = need(await q.range(from, from + 999));
      out.push(...page);
      if (page.length < 1000) return out;
    }
  }
  return {
    needsPassword: firstVisit,
    async profile() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      return need(await sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle()) || { role: null, email: data.session.user.email };
    },
    async signIn(email, password) { need(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async forgot(email) { need(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    async setPassword(password) { need(await sb.auth.updateUser({ password })); },
    async load(role) {
      const S = Object.fromEntries(ALL.map((t) => [t, []]));
      await Promise.all(TABLES[role].map(async (t) => { S[t] = await all(t); }));
      if (role === 'student') S.lecturers = need(await sb.rpc('my_lecturers'));
      if (role === 'lecturer') {
        const r = need(await sb.rpc('my_class_roster'));
        S.students = [...new Map(r.map((x) => [x.student_id, { id: x.student_id, student_no: x.student_no, full_name: x.full_name }])).values()];
        S.enrolments = r.map((x) => ({ id: x.class_id + x.student_id, class_id: x.class_id, student_id: x.student_id, status: x.status }));
      }
      return S;
    },
    async insert(table, rows) { return need(await sb.from(table).insert(rows).select()); },
    async update(table, id, patch) {
      const d = need(await sb.from(table).update(patch).eq('id', id).select());
      if (!d.length) throw new Error('This could not be changed. Your role may not allow it, or it is locked.');
    },
    async setRate(lecturer_id, hourly_rate) { need(await sb.from('lecturer_rates').upsert({ lecturer_id, hourly_rate })); },
    async remove(table, id) { need(await sb.from(table).delete().eq('id', id)); },
    async rpc(name, args) { return need(await sb.rpc(name, args)); },
    async invoke(name, body) {
      const { data, error } = await sb.functions.invoke(name, { body });
      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        throw new Error(detail?.error || 'The sending service could not be reached. Check that it has been set up.');
      }
      return data;
    },
  };
}
