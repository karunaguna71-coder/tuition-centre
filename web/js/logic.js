// Calculations and formatting. Nothing here touches the page or the network.
import { config } from './config.js';

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone }).format(new Date());
const utc = (d) => new Date(d + 'T00:00:00Z');
export const addDays = (d, n) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonths = (d, n) => {
  const x = utc(d), day = x.getUTCDate();
  x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n);
  x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate()));
  return x.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = (d) => utc(d).getUTCDay() || 7; // 1 = Monday
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const df = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o });
const short = df({ day: 'numeric', month: 'short', year: 'numeric' }), long = df({ weekday: 'long', day: 'numeric', month: 'long' }),
  mon = df({ month: 'short' }), monY = df({ month: 'long', year: 'numeric' });
export const date = (d) => (d ? short.format(utc(d)) : '');
export const longDate = (d) => long.format(utc(d));
export const monthName = (m) => monY.format(utc(m + '-01'));
export const monthShort = (m) => mon.format(utc(m + '-01'));
export const when = (ts) => new Intl.DateTimeFormat('en-GB', { timeZone: config.timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
export const timeNow = () => new Intl.DateTimeFormat('en-GB', { timeZone: config.timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date());
export const time = (t) => t.slice(0, 5);
export const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = (a, f = (x) => x) => round2(a.reduce((t, x) => t + Number(f(x) || 0), 0));
export const money = (n) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: config.currency }).format(n);
export const money0 = (n) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: config.currency, maximumFractionDigits: 0 }).format(n);
export const age = (dob) => { const t = today(); return t.slice(0, 4) - dob.slice(0, 4) - (t.slice(5) < dob.slice(5) ? 1 : 0); };

/** 07700 900123 becomes +447700900123, the form WhatsApp needs. */
export function phone(raw) {
  let p = (raw || '').replace('(0)', '').replace(/[\s()\-.]/g, '');
  if (!p) return null;
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (p.startsWith('0')) p = config.countryCode + p.slice(1);
  if (!/^\+[1-9]\d{7,14}$/.test(p)) throw new Error('Check the phone number: ' + raw);
  return p;
}

/** Adds the links and totals the screens need to the raw tables. */
export function index(S) {
  const by = (t) => new Map((S[t] || []).map((x) => [x.id, x]));
  const m = { students: by('students'), lecturers: by('lecturers'), courses: by('courses'), classes: by('classes'), sessions: by('sessions') };
  S.get = (t, id) => m[t].get(id);
  S.courses.forEach((c, i) => { c.hue = i % 6; });
  for (const c of S.classes) {
    c.course = m.courses.get(c.course_id) || { title: c.name, code: '', hue: 0 };
    c.lecturer = m.lecturers.get(c.lecturer_id);
    c.roster = [];
  }
  for (const e of S.enrolments) {
    e.student = m.students.get(e.student_id); e.class = m.classes.get(e.class_id);
    if (e.status === 'active' && e.class && e.student) e.class.roster.push(e.student);
  }
  for (const c of S.classes) c.roster.sort((a, b) => a.full_name.localeCompare(b.full_name));
  for (const s of S.sessions) s.class = m.classes.get(s.class_id);
  S.sessions = S.sessions.filter((s) => s.class).sort((a, b) => (a.session_date + a.start_time).localeCompare(b.session_date + b.start_time));
  const paid = {};
  for (const p of S.payments) (paid[p.invoice_id] ||= []).push(p);
  const last = {};
  for (const f of S.fee_followups) if (!last[f.invoice_id] || f.created_at > last[f.invoice_id].created_at) last[f.invoice_id] = f;
  const t = today();
  for (const i of S.invoices) {
    i.student = m.students.get(i.student_id);
    i.payments = paid[i.id] || [];
    i.paid = sum(i.payments, (p) => p.amount);
    i.balance = i.status === 'void' ? 0 : round2(i.amount - i.paid);
    i.late = i.balance > 0 ? daysBetween(i.due_on, t) : 0;
    i.state = i.status === 'void' ? 'cancelled' : i.balance <= 0 ? 'paid' : i.late > 0 ? 'overdue' : i.paid > 0 ? 'part paid' : 'due';
    i.followup = last[i.id];
  }
  S.invoices.sort((a, b) => a.due_on.localeCompare(b.due_on));
  return S;
}

/** Share of marked classes attended (present or late). Excused absences are left out. */
export function attendanceRate(rows) {
  const counted = rows.filter((a) => a.status !== 'excused');
  return counted.length ? Math.round((100 * counted.filter((a) => a.status !== 'absent').length) / counted.length) : null;
}
export const missingRegisters = (S) => {
  const t = today(), from = addDays(t, -14);
  return S.sessions.filter((s) => s.status === 'scheduled' && s.session_date < t && s.session_date >= from && s.class.roster.length);
};

/** Cash in and out for a month (YYYY-MM), by the date money actually moved. */
export function cash(S, m) {
  const inn = sum(S.payments.filter((p) => p.paid_on.startsWith(m)), (p) => p.amount);
  const costs = sum(S.expenses.filter((e) => e.paid_on?.startsWith(m)), (e) => e.amount);
  const pay = sum(S.lecturer_payments.filter((e) => e.paid_on?.startsWith(m)), (e) => e.amount);
  return { m, in: inn, costs, pay, out: round2(costs + pay), net: round2(inn - costs - pay) };
}
export const lastMonths = (n) => Array.from({ length: n }, (_, i) => addMonths(today().slice(0, 7) + '-01', i - n + 1).slice(0, 7));
