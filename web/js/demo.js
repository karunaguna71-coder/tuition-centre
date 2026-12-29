// Demo mode: made-up data held in memory. Runs when config.js has no Supabase address.
import { today, addDays, addMonths, weekday, mins, round2, sum, money, date } from './logic.js';
import { ALL } from './supabase.js';

let n = 0;
const id = () => 'demo-' + ++n;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const T = today(), wd = weekday(T), stamp = (d, h = 10) => `${d}T${String(h).padStart(2, '0')}:00:00Z`;
const D = Object.fromEntries(ALL.map((t) => [t, []]));
const add = (t, row) => { const r = { id: id(), ...row }; D[t].push(r); return r; };
const counters = { student: 1001, invoice: 1001, receipt: 5001 };

function build() {
  const courses = [['AAT-L2', 'AAT Level 2 Bookkeeping', 650], ['DIG', 'Everyday Digital Skills', 180], ['ENG-FS', 'Functional Skills English', 280],
    ['IELTS', 'IELTS Preparation', 420], ['MAT-GCSE', 'GCSE Maths Resit', 360], ['PY', 'Python for Beginners', 390]]
    .map(([code, title, fee]) => add('courses', { code, title, fee, active: true, description: '' }));
  const lect = [['Priya Raman', 'Maths', 32], ['Tom Ashdown', 'English, IELTS', 28], ['Grace Oyelaran', 'Accounting', 36], ['Marek Nowak', 'Computing', 34], ['Helen Brice', 'English', 27]]
    .map(([full_name, subjects, rate], i) => {
      const l = add('lecturers', { full_name, subjects, email: full_name.split(' ')[0].toLowerCase() + '@example.com', phone: '+44770090010' + i, email_ok: true, whatsapp_ok: i !== 4, status: 'active', profile_id: i < 3 ? id() : null });
      D.lecturer_rates.push({ lecturer_id: l.id, hourly_rate: rate }); return l;
    });
  const day = (k) => ((wd - 1 + k) % 7) + 1;
  const classes = [
    [4, 0, 'Maths evening', 'Room 1', [day(0), day(2)], '18:00', '20:00'], [3, 1, 'IELTS morning', 'Room 2', [day(0), day(3)], '10:00', '12:30'],
    [0, 2, 'AAT day group', 'Room 3', [day(0)], '09:30', '13:30'], [5, 3, 'Python evening', 'IT suite', [day(0), day(4)], '18:30', '20:30'],
    [1, 3, 'Digital skills', 'IT suite', [day(1)], '14:00', '16:00'], [2, 4, 'English afternoon', 'Room 2', [day(0), day(5)], '13:30', '15:30'],
  ].map(([c, l, name, room, weekdays, start_time, end_time]) => {
    const k = add('classes', { course_id: courses[c].id, lecturer_id: lect[l].id, name, room, weekdays: weekdays.sort(), start_time, end_time, start_date: addDays(T, -56), end_date: addDays(T, 42), capacity: 12, status: 'open' });
    sessionsFor(k, k.start_date); return k;
  });
  const names = ['Amelia Carter', 'Bashir Khan', 'Chloe Bennett', 'Daniel Osei', 'Elena Petrova', 'Farah Siddiqui', 'George Hall', 'Hannah Lewis', 'Ibrahim Yusuf', 'Joanna Kowalska', 'Kieran Doyle', 'Leila Haddad', 'Marcus Reid', 'Nadia Ali', 'Oliver Grant', 'Patricia Mensah', 'Quentin Shaw', 'Rosa Alvarez', 'Samuel Adeyemi', 'Tanya Mistry', 'Umar Farooq', 'Vera Lindqvist', 'William Pryce', 'Yasmin Begum'];
  names.forEach((full_name, i) => {
    const a = i === 2 ? 17 : [24, 31, 17, 45, 38, 19, 58, 22, 27, 41, 20, 33][i % 12] + (i % 3 && i % 12 !== 2 ? 1 : i % 12 === 2 ? 2 : 0);
    const s = add('students', {
      student_no: 'S' + counters.student++, full_name, date_of_birth: addDays(addMonths(T, -12 * a), -i * 9 - 1), email: full_name.toLowerCase().replace(' ', '.') + '@example.com',
      phone: '+4477009002' + String(i).padStart(2, '0'), address: `${i * 3 + 4} Sample Street`, emergency_name: 'Contact for ' + full_name.split(' ')[0], emergency_phone: '+4477009003' + String(i).padStart(2, '0'),
      email_ok: true, whatsapp_ok: i % 4 !== 3, status: 'active', notes: i === 6 ? 'Prefers to sit near the front.' : '', profile_id: i % 2 ? null : id(), created_at: stamp(addDays(T, -60)),
    });
    const ks = i % 3 === 0 ? [classes[i % 6], classes[(i + 5) % 6]] : [classes[i % 6]];
    ks.forEach((k, j) => {
      const course = courses.find((c) => c.id === k.course_id), parts = course.fee > 200 ? 3 : 1;
      const e = add('enrolments', { student_id: s.id, class_id: k.id, enrolled_on: addDays(T, -60), agreed_fee: course.fee, status: 'active' });
      bill(s.id, e.id, course, course.fee, parts, addDays(T, -55 + (i % 9) - j));
    });
  });
  // Payments: most people pay on time, some are late or part way.
  D.invoices.forEach((v, i) => {
    if (v.due_on > T) return;
    if (i % 7 === 2) return;
    pay(v, i % 11 === 5 ? round2(v.amount / 2) : v.amount, pick(['card', 'cash', 'bank transfer', 'card']), addDays(v.due_on, -Math.floor(rnd() * 4)));
  });
  for (const s of D.sessions.filter((x) => x.session_date < T)) {
    if (s.session_date === D.sessions.filter((x) => x.session_date < T).map((x) => x.session_date).sort().pop() && !D._gap) { D._gap = 1; continue; }
    const k = D.classes.find((c) => c.id === s.class_id);
    register(s, Object.fromEntries(D.enrolments.filter((e) => e.class_id === k.id).map((e) => [e.student_id, e.student_id === D.students[10].id && rnd() < 0.6 ? 'absent' : rnd() < 0.82 ? 'present' : pick(['late', 'absent', 'excused', 'absent'])])));
  }
  D.work_logs.forEach((w) => { if (w.work_date < addDays(T, -6)) w.status = 'approved'; });
  add('work_logs', { lecturer_id: lect[0].id, session_id: null, work_date: addDays(T, -1), hours: 1.5, kind: 'marking', note: 'Mock papers', status: 'submitted', payment_id: null });
  const m0 = T.slice(0, 7) + '-01';
  lect.forEach((l) => { if (D.work_logs.some((w) => w.lecturer_id === l.id && w.work_date < m0 && w.status === 'approved')) { const p = rpc.create_lecturer_payment({ p_lecturer: l.id, p_from: addMonths(m0, -1), p_to: addDays(m0, -1) }, 1); if (p) Object.assign(D.lecturer_payments.at(-1), { status: 'paid', paid_on: addDays(m0, 4) <= T ? addDays(m0, 4) : T, reference: 'BACS' }); } });
  for (let k = -5; k <= 0; k++) {
    const m = addMonths(m0, k), rows = [['rent', 'Centre rent', 'Hartwell Estates', 1450, 0], ['electricity', 'Electricity', 'Northline Energy', 165 + ((k * k * 7) % 60), 9], ['internet and phone', 'Broadband and phone', 'Swiftwire', 48, 11], ['water', 'Water', 'Vale Water', 39, 14], ['insurance', 'Public liability', 'Keystone Cover', 62, 2]];
    rows.forEach(([category, description, supplier, amount, d]) => { const due_on = addDays(m, d); add('expenses', { category, description, supplier, amount, due_on, recurring: true, paid_on: k < 0 || (due_on < T && category !== 'water') ? (due_on <= T ? due_on : null) : null }); });
    if (k < 0) { const l = lect[(k + 5) % 5], h = 48 + (k + 5) * 3, r = D.lecturer_rates[(k + 5) % 5].hourly_rate; add('lecturer_payments', { lecturer_id: l.id, period_start: addMonths(m, -1), period_end: addDays(m, -1), hours: h, hourly_rate: r, amount: h * r, status: 'paid', paid_on: addDays(m, 4), reference: 'BACS', created_at: stamp(addDays(m, 1)) }); }
    if (k < -1) { D.payments.push({ id: id(), receipt_no: 'R-' + (4900 + k), invoice_id: 'earlier-term', amount: 4900 + (k + 5) * 260 - (k % 2) * 180, method: 'card', paid_on: addDays(m, 12), created_at: stamp(addDays(m, 12)) }); }
  }
  add('expenses', { category: 'supplies', description: 'Whiteboard pens and paper', supplier: 'Deskmate', amount: 84.5, due_on: addDays(T, -3), paid_on: addDays(T, -3), recurring: false });
  [['Fee reminder', 'Fee reminder', 'Hello {name}, a reminder that {balance} for {invoice} was due on {due}. Please pay at reception or by bank transfer. If you have already paid, please ignore this message.'],
    ['Class cancelled', 'Class cancelled', 'Hello {name}, your next class has been cancelled. We will let you know the new date soon.'],
    ['Missed class', 'We missed you', 'Hello {name}, we noticed you missed your last class. Please contact reception if you need help catching up.'],
    ['Hours reminder', 'Please check your hours', 'Hello {name}, please check your hours for this month and add anything that is missing.']]
    .forEach(([name, subject, body]) => add('message_templates', { name, subject, body }));
  const late = D.invoices.filter((v) => v.due_on < T && !D.payments.some((p) => p.invoice_id === v.id));
  if (late[0]) add('fee_followups', { invoice_id: late[0].id, contacted_on: addDays(T, -4), channel: 'phone', outcome: 'Waiting for wages, will pay in full', promised_on: addDays(T, -1), next_action_on: T, created_at: stamp(addDays(T, -4)) });
  if (late[1]) add('fee_followups', { invoice_id: late[1].id, contacted_on: addDays(T, -2), channel: 'whatsapp', outcome: 'Asked for bank details, sent them', promised_on: addDays(T, 3), next_action_on: addDays(T, 4), created_at: stamp(addDays(T, -2)) });
  const msg = (o) => add('messages', { direction: 'in', status: 'received', student_id: null, lecturer_id: null, subject: null, error: null, ...o });
  msg({ channel: 'whatsapp', student_id: D.students[4].id, address: D.students[4].phone, body: 'Hi, I will be about 20 minutes late today, my train is delayed.', created_at: stamp(T, 8) });
  msg({ channel: 'portal', lecturer_id: lect[0].id, body: 'Could someone print 12 copies of the mock paper before tonight please?', created_at: stamp(addDays(T, -1), 15) });
  msg({ direction: 'out', channel: 'email', status: 'sent', student_id: D.students[0].id, address: D.students[0].email, subject: 'Welcome', body: 'Hello Amelia, your place is confirmed. See you at your first class.', created_at: stamp(addDays(T, -50)), sent_at: stamp(addDays(T, -50)) });
  [['manager', 'Alex Morgan'], ['admin', 'Bea Collins'], ['receptionist', 'Chris Dunn'], ['accounts', 'Dina Shah']].forEach(([role, full_name]) => add('profiles', { role, full_name, email: full_name.split(' ')[0].toLowerCase() + '@example.com', active: true }));
}
const sessionsFor = (k, from) => { for (let d = from > k.start_date ? from : k.start_date; d <= k.end_date; d = addDays(d, 1)) if (k.weekdays.includes(weekday(d)) && !D.sessions.some((s) => s.class_id === k.id && s.session_date === d)) add('sessions', { class_id: k.id, session_date: d, start_time: k.start_time, end_time: k.end_time, status: 'scheduled' }); };
const bill = (student_id, enrolment_id, course, fee, parts, first) => {
  const part = Math.floor((fee * 100) / parts) / 100;
  for (let i = 0; i < parts; i++) add('invoices', { invoice_no: 'INV-' + counters.invoice++, student_id, enrolment_id, description: course.title + (parts > 1 ? ` (instalment ${i + 1} of ${parts})` : ''), amount: i === parts - 1 ? round2(fee - part * (parts - 1)) : part, issued_on: T, due_on: addMonths(first, i), status: 'open' });
};
const pay = (v, amount, method, paid_on, reference = '') => {
  const total = round2(sum(D.payments.filter((p) => p.invoice_id === v.id), (p) => p.amount) + amount);
  if (total > v.amount) throw new Error('That is more than the balance on ' + v.invoice_no);
  if (total < 0) throw new Error('A refund cannot be more than the amount paid');
  return add('payments', { receipt_no: 'R-' + counters.receipt++, invoice_id: v.id, amount, method, paid_on, reference, created_at: new Date().toISOString() });
};
const register = (s, marks) => {
  for (const [student_id, status] of Object.entries(marks)) {
    const a = D.attendance.find((x) => x.session_id === s.id && x.student_id === student_id);
    if (a) a.status = status; else D.attendance.push({ session_id: s.id, student_id, status });
  }
  s.status = 'held';
  const k = D.classes.find((c) => c.id === s.class_id);
  if (k.lecturer_id && !D.work_logs.some((w) => w.session_id === s.id)) add('work_logs', { lecturer_id: k.lecturer_id, session_id: s.id, work_date: s.session_date, hours: round2((mins(s.end_time) - mins(s.start_time)) / 60), kind: 'teaching', note: k.name, status: 'submitted', payment_id: null });
};
const rpc = {
  enrol_student({ p_student, p_class, p_fee, p_instalments, p_first_due }) {
    const k = D.classes.find((c) => c.id === p_class), had = D.enrolments.find((e) => e.student_id === p_student && e.class_id === p_class);
    if (had && had.status !== 'withdrawn') throw new Error('This student is already in this class');
    if (D.enrolments.filter((e) => e.class_id === p_class && e.status === 'active').length >= k.capacity) throw new Error('This class is full');
    const e = had ? Object.assign(had, { status: 'active', agreed_fee: p_fee }) : add('enrolments', { student_id: p_student, class_id: p_class, enrolled_on: T, agreed_fee: p_fee, status: 'active' });
    if (p_fee > 0) bill(p_student, e.id, D.courses.find((c) => c.id === k.course_id), p_fee, p_instalments, p_first_due);
  },
  save_register({ p_session, p_marks }) { register(D.sessions.find((s) => s.id === p_session), p_marks); },
  create_lecturer_payment({ p_lecturer, p_from, p_to }, quiet) {
    const rows = D.work_logs.filter((w) => w.lecturer_id === p_lecturer && w.status === 'approved' && !w.payment_id && w.work_date >= p_from && w.work_date <= p_to);
    if (!rows.length) { if (quiet) return null; throw new Error('There are no approved, unpaid hours in this period'); }
    const rate = D.lecturer_rates.find((r) => r.lecturer_id === p_lecturer)?.hourly_rate;
    if (rate == null) throw new Error('Set an hourly rate for this lecturer first');
    const hours = sum(rows, (w) => w.hours), p = add('lecturer_payments', { lecturer_id: p_lecturer, period_start: p_from, period_end: p_to, hours, hourly_rate: rate, amount: round2(hours * rate), status: 'to pay', paid_on: null, reference: null, created_at: new Date().toISOString() });
    rows.forEach((w) => { w.payment_id = p.id; }); return p.id;
  },
  copy_recurring_expenses({ p_month }) {
    const m = p_month.slice(0, 7), prev = addMonths(m + '-01', -1).slice(0, 7);
    const rows = D.expenses.filter((e) => e.recurring && e.due_on.startsWith(prev) && !D.expenses.some((x) => x.category === e.category && x.description === e.description && x.due_on.startsWith(m)));
    rows.forEach((e) => add('expenses', { ...e, id: id(), due_on: addMonths(e.due_on, 1), paid_on: null })); return rows.length;
  },
  mark_sent_by_hand({ p_message }) { Object.assign(D.messages.find((m) => m.id === p_message), { status: 'sent', error: null, sent_at: new Date().toISOString() }); },
};

export function connectDemo() {
  build();
  let me = null;
  const pub = (rows, ...keys) => rows.map((r) => Object.fromEntries(keys.map((k) => [k, r[k]])));
  return {
    demo: true,
    become(role) {
      const p = D.profiles.find((x) => x.role === role), person = role === 'student' ? D.students[0] : role === 'lecturer' ? D.lecturers[0] : null;
      me = p || { id: 'demo-' + role, role, full_name: person.full_name, email: person.email, active: true };
      me.person = person?.id;
    },
    async profile() { return me; },
    async signOut() {},
    // The same limits the database applies, so the demo shows each role only what it would really see.
    async load(role) {
      const S = structuredClone(Object.fromEntries(ALL.map((t) => [t, D[t]])));
      const hide = (...t) => t.forEach((x) => { S[x] = []; });
      if (role === 'admin' || role === 'receptionist') hide('lecturer_rates', 'work_logs', 'lecturer_payments', 'expenses', 'audit_log');
      if (role === 'receptionist' || role === 'accounts') hide('profiles');
      if (role === 'accounts') hide('attendance', 'audit_log');
      const p = me.person, only = (t, f) => { S[t] = S[t].filter(f); };
      if (role === 'student') {
        hide('expenses', 'work_logs', 'lecturer_payments', 'lecturer_rates', 'fee_followups', 'message_templates', 'profiles', 'audit_log');
        only('students', (s) => s.id === p); only('enrolments', (e) => e.student_id === p); only('attendance', (a) => a.student_id === p);
        const ks = new Set(S.enrolments.filter((e) => e.status !== 'withdrawn').map((e) => e.class_id));
        only('classes', (c) => ks.has(c.id)); only('sessions', (s) => ks.has(s.class_id)); only('invoices', (i) => i.student_id === p);
        const iv = new Set(S.invoices.map((i) => i.id)); only('payments', (x) => iv.has(x.invoice_id)); only('messages', (m) => m.student_id === p);
        S.lecturers = pub(S.lecturers, 'id', 'full_name');
      }
      if (role === 'lecturer') {
        hide('expenses', 'invoices', 'payments', 'fee_followups', 'message_templates', 'profiles', 'audit_log');
        only('classes', (c) => c.lecturer_id === p); const ks = new Set(S.classes.map((c) => c.id));
        only('sessions', (s) => ks.has(s.class_id)); only('enrolments', (e) => ks.has(e.class_id)); const st = new Set(S.enrolments.map((e) => e.student_id));
        S.students = pub(S.students.filter((s) => st.has(s.id)), 'id', 'student_no', 'full_name');
        const ss = new Set(S.sessions.map((s) => s.id)); only('attendance', (a) => ss.has(a.session_id)); only('lecturers', (l) => l.id === p);
        for (const t of ['lecturer_rates', 'work_logs', 'lecturer_payments', 'messages']) only(t, (x) => x.lecturer_id === p);
      }
      return S;
    },
    async insert(table, rows) {
      return [rows].flat().map((r) => {
        if (table === 'students') {
          if (r.date_of_birth > addMonths(T, -192)) throw new Error('Students must be at least 16 years old');
          if (r.date_of_birth > addMonths(T, -216) && !(r.emergency_name && r.emergency_phone)) throw new Error('A parent or guardian name and phone number is needed for students under 18');
          return add(table, { student_no: 'S' + counters.student++, status: 'active', created_at: new Date().toISOString(), ...r });
        }
        if (table === 'payments') return pay(D.invoices.find((v) => v.id === r.invoice_id), r.amount, r.method, r.paid_on, r.reference);
        if (table === 'classes') { const k = add(table, { status: 'open', ...r }); sessionsFor(k, k.start_date); return k; }
        if (table === 'invoices') return add(table, { invoice_no: 'INV-' + counters.invoice++, issued_on: T, status: 'open', ...r });
        if (table === 'messages') { const p = D.students.find((s) => s.id === r.student_id) || D.lecturers.find((l) => l.id === r.lecturer_id); return add(table, { direction: 'out', status: r.direction === 'in' ? 'received' : r.channel === 'portal' ? 'sent' : 'queued', address: r.channel === 'email' ? p.email : p.phone, created_at: new Date().toISOString(), ...r }); }
        if (table === 'lecturers') return add(table, { email_ok: true, whatsapp_ok: false, status: 'active', ...r });
        return add(table, { created_at: new Date().toISOString(), active: true, status: table === 'work_logs' ? 'submitted' : 'active', ...(table === 'fee_followups' ? { contacted_on: T } : {}), ...r });
      });
    },
    async update(table, key, patch) {
      const r = D[table].find((x) => x.id === key);
      if (table === 'invoices' && patch.status === 'void' && sum(D.payments.filter((p) => p.invoice_id === key), (p) => p.amount)) throw new Error('Refund the payments before cancelling this invoice');
      Object.assign(r, patch);
      if (table === 'classes' && patch.weekdays) { D.sessions = D.sessions.filter((s) => !(s.class_id === key && s.status === 'scheduled' && s.session_date >= T)); sessionsFor(r, T); }
    },
    async setRate(lecturer_id, hourly_rate) { const r = D.lecturer_rates.find((x) => x.lecturer_id === lecturer_id); if (r) r.hourly_rate = hourly_rate; else D.lecturer_rates.push({ lecturer_id, hourly_rate }); },
    async remove(table, key) { D[table] = D[table].filter((x) => x.id !== key); },
    async rpc(name, args) { return rpc[name](args); },
    async invoke(name, body) {
      if (name === 'send-messages') { body.ids.forEach((i) => rpc.mark_sent_by_hand({ p_message: i })); return { sent: body.ids.length, failed: 0 }; }
      if (body.person_id) (D.students.find((s) => s.id === body.person_id) || D.lecturers.find((s) => s.id === body.person_id)).profile_id = id();
      else add('profiles', { role: body.role, full_name: body.full_name, email: body.email, active: true });
      return { ok: true };
    },
  };
}
