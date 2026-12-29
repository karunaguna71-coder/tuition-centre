// One function per screen. Each returns HTML; the buttons are handled in actions.js.
import { config } from './config.js';
import { html, table, tag, btn, empty } from './ui.js';
import * as L from './logic.js';
const { money, money0, date, time, sum, today, addDays } = L;

const book = (c) => html`<span class="book h${c.hue}"></span>`;
const className = (c) => html`${book(c.course)}${c.name}`;
const days = (c) => c.weekdays.map((d) => L.DAYS[d - 1]).join(', ');
const head = (title, sub, acts) => html`<div class="head"><div><h1>${title}</h1>${sub && html`<p>${sub}</p>`}</div><div class="acts">${acts}</div></div>`;
const figs = (rows) => html`<div class="figs">${rows.map(([n, l, bad]) => html`<div class="${bad && 'bad'}"><b>${n}</b><span>${l}</span></div>`)}</div>`;
const match = (q, ...f) => !q || f.join(' ').toLowerCase().includes(q.toLowerCase());
const search = (st, label) => html`<input type="search" id="q" data-filter="q" value="${st.q}" placeholder="${label}" aria-label="${label}">`;
const pickOne = (st, key, label, opts) => html`<select id="s-${key}" data-filter="${key}" aria-label="${label}">${opts.map(([v, l]) => html`<option value="${v}" ${v === (st[key] ?? opts[0][0]) ? SEL : ''}>${l}</option>`)}</select>`;
const SEL = html`selected`;
const tabs = (st, key, opts) => html`<div class="tabs">${opts.map(([v, l]) => html`<button type="button" data-tab="${key}" data-v="${v}" aria-pressed="${String(v === (st[key] ?? opts[0][0]))}">${l}</button>`)}</div>`;
const person = (S, m) => S.get('students', m.student_id) || S.get('lecturers', m.lecturer_id);

export const canDo = {
  editPeople: ['manager', 'admin', 'receptionist'], teaching: ['manager', 'admin'], register: ['manager', 'admin', 'receptionist', 'lecturer'],
  takePayment: ['manager', 'receptionist', 'accounts'], invoice: ['manager', 'accounts'], money: ['manager', 'accounts'], invite: ['manager', 'admin'],
};
const can = (S, k) => canDo[k].includes(S.me.role);

export function board(S, sessions, showNow = true) {
  if (!sessions.length) return empty('No classes on this day.');
  const from = Math.min(...sessions.map((s) => Math.floor(L.mins(s.start_time) / 60)), 17), to = Math.max(...sessions.map((s) => Math.ceil(L.mins(s.end_time) / 60)), from + 6);
  const pc = (m) => (100 * (m - from * 60)) / ((to - from) * 60);
  const at = pc(L.mins(L.timeNow()));
  return html`<div class="board"><div class="hours">${Array.from({ length: to - from }, (_, i) => html`<i style="left:${(100 * i) / (to - from)}%">${from + i}:00</i>`)}${showNow && at > 0 && at < 100 && html`<div class="now" style="left:${at}%"></div>`}</div>
    ${sessions.map((s) => html`<div class="lane"><button type="button" class="slot h${s.class.course.hue} ${s.status === 'cancelled' && 'gone'}" style="left:${Math.min(pc(L.mins(s.start_time)), 82)}%;width:${pc(L.mins(s.end_time)) - pc(L.mins(s.start_time))}%" data-act="${can(S, 'register') ? 'openRegister' : 'openClass'}" data-id="${can(S, 'register') ? s.id : s.class_id}">
      <b>${s.class.name}</b><span>${time(s.start_time)} to ${time(s.end_time)}${s.class.room && `, ${s.class.room}`}</span><span>${s.status === 'cancelled' ? 'Cancelled' : s.status === 'held' ? 'Register taken' : S.me.role === 'student' ? s.class.lecturer?.full_name : `${s.class.roster.length} ${s.class.roster.length === 1 ? 'student' : 'students'}${s.class.lecturer && S.me.role !== 'lecturer' ? ', ' + s.class.lecturer.full_name : ''}`}</span></button></div>`)}</div>`;
}

const payTable = (S, rows) => table([['Lecturer', (p) => S.get('lecturers', p.lecturer_id)?.full_name], ['Period', (p) => `${date(p.period_start)} to ${date(p.period_end)}`], ['Hours', (p) => p.hours, 'num'], ['Rate', (p) => money(p.hourly_rate), 'num'],
  ['Amount', (p) => money(p.amount), 'num'], ['Status', (p) => html`${tag(p.status)} ${p.paid_on && html`<small>${date(p.paid_on)}</small>`}`], ['', (p) => can(S, 'money') && p.status === 'to pay' && btn('markPayPaid', 'Mark as paid', { id: p.id }), 'do']], rows, 'No payments yet.');

function invoiceTable(S, rows, showStudent = true) {
  return table([['Invoice', (i) => btn('openInvoice', i.invoice_no, { id: i.id }, 'link')], showStudent && ['Student', (i) => btn('openStudent', i.student?.full_name, { id: i.student_id }, 'link')], ['For', (i) => i.description],
    ['Due', (i) => date(i.due_on)], ['Amount', (i) => money(i.amount), 'num'], ['To pay', (i) => money(i.balance), 'num'], ['Status', (i) => tag(i.state, i.state === 'overdue' ? `${i.late} days late` : i.state)],
    can(S, 'takePayment') && ['', (i) => i.balance > 0 && btn('takePayment', 'Take payment', { id: i.id }), 'do']].filter(Boolean), rows, 'No fees match.');
}
const messageList = (S, rows, none) => !rows.length ? empty(none) : rows.map((m) => {
  const p = person(S, m), staff = !['student', 'lecturer'].includes(S.me.role), mine = !staff && m.direction === 'in', via = { email: 'Email', whatsapp: 'WhatsApp', portal: 'Website' }[m.channel];
  return html`<article class="msg ${m.status === 'received' && staff && 'new'}"><div class="sec"><h3>${staff ? (m.direction === 'in' ? 'From ' : 'To ') + (p?.full_name || m.address || 'unknown') : mine ? 'You' : config.centreName}</h3><small>${via}, ${L.when(m.created_at)} ${staff ? tag(m.status, m.status === 'received' ? 'new' : m.status) : ''}</small></div>
    ${m.subject && html`<b>${m.subject}</b>`}<p>${m.body}</p>${staff && m.error && html`<p class="err">Not sent: ${m.error}</p>`}
    ${staff && html`<div class="acts">${m.status === 'received' && [p && btn('compose', 'Reply', { id: p.id, reply: m.id }, 'main'), btn('handled', 'Mark as dealt with', { id: m.id })]}
    ${m.direction === 'out' && ['failed', 'queued'].includes(m.status) && [m.channel === 'whatsapp' ? html`<a class="btn" style="display:grid;place-items:center" target="_blank" rel="noopener" href="https://wa.me/${m.address.slice(1)}?text=${encodeURIComponent(m.body)}">Open in WhatsApp</a>` : html`<a class="btn" style="display:grid;place-items:center" href="mailto:${m.address}?subject=${encodeURIComponent(m.subject || '')}&body=${encodeURIComponent(m.body)}">Open in email app</a>`, btn('sentByHand', 'Mark as sent', { id: m.id })]}</div>`}</article>`;
});
const newest = (S) => [...S.messages].sort((a, b) => b.created_at.localeCompare(a.created_at));

const lecturerList = (S) => html`<section id="lecturers"><div class="sec"><h2>Lecturers</h2>${can(S, 'teaching') && btn('addLecturer', 'Add lecturer', {}, S.me.role === 'admin' ? 'main' : '')}</div>${table([['Name', (l) => l.full_name], ['Subjects', (l) => l.subjects], ['Email', (l) => l.email], ['Phone', (l) => l.phone], ['Classes', (l) => S.classes.filter((c) => c.lecturer_id === l.id && c.status === 'open').map((c) => c.name).join(', ')], ['Status', (l) => tag(l.status)],
      ['', (l) => html`<div class="acts">${btn('compose', 'Message', { id: l.id })}${btn('editLecturer', 'Edit', { id: l.id })}${!l.profile_id && btn('invite', 'Invite', { id: l.id, role: 'lecturer' })}</div>`, 'do']], S.lecturers, 'No lecturers yet.')}</section>`;

export const views = {
  today(S) {
    const t = today(), todays = S.sessions.filter((s) => s.session_date === t), late = S.invoices.filter((i) => i.late > 0), missing = L.missingRegisters(S);
    const promised = late.filter((i) => i.followup?.promised_on && i.followup.promised_on < t), inbox = S.messages.filter((m) => m.status === 'received'), hrs = S.work_logs.filter((w) => w.status === 'submitted'), costs = S.expenses.filter((e) => !e.paid_on && e.due_on <= addDays(t, 7));
    const taken = S.payments.filter((p) => p.paid_on === t), role = S.me.role;
    const n = (c, one, many) => (c === 1 ? one : many);
    const jobs = [[missing.length, n(missing.length, 'register not taken', 'registers not taken'), 'registers', role !== 'accounts'], [late.length, `${n(late.length, 'overdue fee', 'overdue fees')}, ${money0(sum(late, (i) => i.balance))}`, 'followups', role !== 'admin'], [promised.length, n(promised.length, 'missed payment promise', 'missed payment promises'), 'followups', role !== 'admin'],
      [inbox.length, n(inbox.length, 'new message', 'new messages'), 'messages', true], [hrs.length, n(hrs.length, 'set of lecturer hours to approve', 'sets of lecturer hours to approve'), 'pay', can(S, 'money')], [costs.length, `${n(costs.length, 'bill', 'bills')} due by ${date(addDays(t, 7))}`, 'costs', can(S, 'money')]].filter((j) => j[3] && j[0]);
    return html`${head(L.longDate(t), `${todays.length} ${todays.length === 1 ? 'class' : 'classes'} today`, [can(S, 'editPeople') && btn('addStudent', 'Register student', {}, 'main'), can(S, 'takePayment') && btn('findPayment', 'Take payment')])}
      ${board(S, todays)}
      <div class="two"><section><h2>Needs attention</h2>${jobs.length ? html`<ul class="list">${jobs.map(([n, l, to]) => html`<li><span><b class="n">${n}</b> ${l}</span><a href="#${to}">Open</a></li>`)}</ul>` : empty('Nothing is waiting. Good time for a tea.')}</section>
      <section><h2>${role === 'admin' ? 'Class places' : 'Taken today'}</h2>${role === 'admin' ? html`<ul class="list">${S.classes.filter((c) => c.status === 'open').map((c) => html`<li><span>${className(c)}</span><span>${c.roster.length} of ${c.capacity}</span></li>`)}</ul>`
        : html`<ul class="list"><li><b>Total</b><b class="n">${money(sum(taken, (p) => p.amount))}</b></li>${['cash', 'card', 'bank transfer', 'other'].map((m) => [m, sum(taken.filter((p) => p.method === m), (p) => p.amount)]).filter((x) => x[1]).map(([m, v]) => html`<li><span>${m}</span><span>${money(v)}</span></li>`)}</ul>`}</section></div>`;
  },

  students(S, st) {
    const rows = S.students.filter((s) => (st.status || 'active') === 'all' || s.status === (st.status || 'active')).filter((s) => match(st.q, s.full_name, s.student_no, s.email, s.phone)).sort((a, b) => a.full_name.localeCompare(b.full_name));
    const owes = (s) => sum(S.invoices.filter((i) => i.student_id === s.id && i.late > 0), (i) => i.balance);
    return html`${head('Students', `${rows.length} shown`, [can(S, 'editPeople') && btn('addStudent', 'Register student', {}, 'main'), btn('exportStudents', 'Export')])}
      <div class="filters">${search(st, 'Find by name, number, email or phone')}${pickOne(st, 'status', 'Status', [['active', 'Active'], ['paused', 'Paused'], ['left', 'Left'], ['all', 'Everyone']])}</div>
      ${table([['Name', (s) => btn('openStudent', s.full_name, { id: s.id }, 'link')], ['Number', (s) => s.student_no], ['Age', (s) => html`${L.age(s.date_of_birth)} ${L.age(s.date_of_birth) < 18 && tag('paused', 'under 18')}`], ['Classes', (s) => S.enrolments.filter((e) => e.student_id === s.id && e.status === 'active').map((e) => e.class?.name).join(', ')], ['Phone', (s) => s.phone], ['Overdue', (s) => owes(s) > 0 && money(owes(s)), 'num']], rows, 'No students match.')}`;
  },

  student(S, st, id) {
    const s = S.get('students', id); if (!s) return empty('That student was not found.', html`<a href="#students">All students</a>`);
    const en = S.enrolments.filter((e) => e.student_id === id), inv = S.invoices.filter((i) => i.student_id === id), rate = L.attendanceRate(S.attendance.filter((a) => a.student_id === id)), msgs = newest(S).filter((m) => m.student_id === id), a = L.age(s.date_of_birth);
    return html`${head(s.full_name, html`${s.student_no} ${tag(s.status)}`, [can(S, 'editPeople') && [btn('enrol', 'Enrol in a class', { id }, 'main'), btn('editStudent', 'Edit', { id })], btn('compose', 'Message', { id }), can(S, 'invoice') && btn('addInvoice', 'Add a charge', { id }), can(S, 'invite') && !s.profile_id && btn('invite', 'Invite to website', { id, role: 'student' })])}
      ${figs([rate != null && [rate + '%', 'attendance'], [money(sum(inv, (i) => i.balance)), 'left to pay'], [money(sum(inv.filter((i) => i.late > 0), (i) => i.balance)), 'overdue', inv.some((i) => i.late > 0)]].filter(Boolean))}
      <div class="two"><section><h2>Classes</h2>${table([['Class', (e) => btn('openClass', className(e.class), { id: e.class_id }, 'link')], ['When', (e) => `${days(e.class)} ${time(e.class.start_time)}`], ['Status', (e) => tag(e.status)], ['', (e) => can(S, 'editPeople') && e.status === 'active' && btn('withdraw', 'Withdraw', { id: e.id }), 'do']], en, 'Not in any class yet.')}</section>
      <section><h2>Details</h2><dl><dt>Born</dt><dd>${date(s.date_of_birth)} (${a})</dd><dt>Email</dt><dd>${s.email}${s.email && !s.email_ok && ' (no email please)'}</dd><dt>Phone</dt><dd>${s.phone}</dd><dt>WhatsApp</dt><dd>${s.whatsapp_ok ? 'Agreed' : 'Not agreed'}</dd><dt>Address</dt><dd>${s.address}</dd><dt>${a < 18 ? 'Guardian' : 'Emergency'}</dt><dd>${s.emergency_name} ${s.emergency_phone}</dd><dt>Website</dt><dd>${s.profile_id ? 'Has a login' : 'No login'}</dd>${s.notes && html`<dt>Notes</dt><dd>${s.notes}</dd>`}</dl></section></div>
      <section><h2>Fees</h2>${invoiceTable(S, inv, false)}</section>
      <section><h2>Messages</h2>${messageList(S, msgs.slice(0, 10), 'No messages yet.')}</section>`;
  },

  classes(S, st) {
    const rows = S.classes.filter((c) => (st.status || 'open') === 'all' || c.status === 'open').sort((a, b) => a.name.localeCompare(b.name));
    const cols = [['Class', (c) => btn('openClass', className(c), { id: c.id }, 'link')], ['Course', (c) => c.course.title], ['When', (c) => `${days(c)} ${time(c.start_time)} to ${time(c.end_time)}`], ['Room', (c) => c.room], S.me.role !== 'lecturer' && ['Lecturer', (c) => c.lecturer?.full_name || 'Not set'], S.me.role !== 'student' && ['Places', (c) => html`${c.roster.length} of ${c.capacity}`, 'num'], ['Ends', (c) => date(c.end_date)]].filter(Boolean);
    if (S.me.role === 'lecturer') return html`${head('My classes')}${table(cols, rows, 'You have no classes yet.')}`;
    return html`${head('Classes and courses', null, can(S, 'teaching') && [btn('addClass', 'Add class', {}, 'main'), btn('addCourse', 'Add course')])}
      <div class="filters">${pickOne(st, 'status', 'Show', [['open', 'Open classes'], ['all', 'All classes']])}</div>${table(cols, rows, 'No classes yet. Add a course first, then a class.')}
      <section><h2>Courses</h2>${table([['Course', (c) => html`${book(c)}${c.title}`], ['Code', (c) => c.code], ['Fee', (c) => money(c.fee), 'num'], ['Status', (c) => tag(c.active ? 'active' : 'closed')], ['', (c) => can(S, 'teaching') && btn('editCourse', 'Edit', { id: c.id }), 'do']], S.courses, 'No courses yet.')}</section>`;
  },

  class(S, st, id) {
    const c = S.get('classes', id); if (!c) return empty('That class was not found.');
    const ss = S.sessions.filter((s) => s.class_id === id), t = today(), next = ss.filter((s) => s.session_date >= t).slice(0, 8), past = ss.filter((s) => s.session_date < t).reverse().slice(0, 8), ids = new Set(ss.map((s) => s.id));
    const rate = (sid) => { const r = L.attendanceRate(S.attendance.filter((a) => a.student_id === sid && ids.has(a.session_id))); return r == null ? '' : r + '%'; }, staff = !['student', 'lecturer'].includes(S.me.role);
    const sessions = (rows, none) => table([['Date', (s) => L.longDate(s.session_date)], ['Time', (s) => `${time(s.start_time)} to ${time(s.end_time)}`], ['Status', (s) => tag(s.status)], ['', (s) => html`<div class="acts">${can(S, 'register') && s.status !== 'cancelled' && s.session_date <= t && btn('openRegister', 'Register', { id: s.id })}${can(S, 'teaching') && s.status === 'scheduled' && s.session_date >= t && btn('cancelSession', 'Cancel class', { id: s.id })}</div>`, 'do']], rows, none);
    return html`${head(c.name, html`${book(c.course)}${c.course.title}`, [can(S, 'teaching') && btn('editClass', 'Edit', { id }), staff && c.roster.length > 0 && btn('compose', 'Message the class', { to: 'class:' + id }, 'main')])}
      <dl><dt>When</dt><dd>${days(c)}, ${time(c.start_time)} to ${time(c.end_time)}</dd><dt>Dates</dt><dd>${date(c.start_date)} to ${date(c.end_date)}</dd><dt>Room</dt><dd>${c.room || 'Not set'}</dd><dt>Lecturer</dt><dd>${c.lecturer?.full_name || 'Not set'}</dd></dl>
      <div class="two"><section><h2>Coming up</h2>${sessions(next, 'No more dates.')}${S.me.role !== 'student' && html`<h2>Recent</h2>${sessions(past, 'None yet.')}`}</section>
      ${S.me.role !== 'student' && html`<section><h2>Students</h2>${table([['Name', (s) => staff ? btn('openStudent', s.full_name, { id: s.id }, 'link') : s.full_name], S.me.role !== 'accounts' && ['Attendance', (s) => rate(s.id), 'num']].filter(Boolean), c.roster, 'Nobody is enrolled yet.')}</section>`}</div>`;
  },

  registers(S, st) {
    const d = st.date || today(), rows = S.sessions.filter((s) => s.session_date === d), missing = L.missingRegisters(S);
    return html`${head('Registers', L.longDate(d))}<div class="filters"><input type="date" id="reg-date" data-filter="date" value="${d}" aria-label="Date">${d !== today() && btn('goToday', 'Today')}</div>
      ${board(S, rows, d === today())}
      <section><h2>Not taken in the last 14 days</h2>${table([['Class', (s) => className(s.class)], ['Date', (s) => L.longDate(s.session_date)], ['Lecturer', (s) => s.class.lecturer?.full_name], ['', (s) => btn('openRegister', 'Take register', { id: s.id }), 'do']], missing, 'All registers are up to date.')}</section>
      ${S.me.role !== 'lecturer' && html`<section><h2>Low attendance</h2>${table([['Student', (x) => btn('openStudent', x.s.full_name, { id: x.s.id }, 'link')], ['Attendance', (x) => x.r + '%', 'num'], ['', (x) => btn('compose', 'Message', { id: x.s.id }), 'do']], S.students.filter((s) => s.status === 'active').map((s) => ({ s, r: L.attendanceRate(S.attendance.filter((a) => a.student_id === s.id)) })).filter((x) => x.r != null && x.r < 75).sort((a, b) => a.r - b.r), 'Everyone is at 75% or above.')}</section>`}`;
  },

  register(S, st, id) {
    const s = S.get('sessions', id); if (!s?.class) return empty('That class was not found.');
    const had = Object.fromEntries(S.attendance.filter((a) => a.session_id === id).map((a) => [a.student_id, a.status])), future = s.session_date > today();
    const people = [...new Map([...s.class.roster, ...S.students.filter((x) => had[x.id])].map((x) => [x.id, x])).values()];
    return html`${head(s.class.name, `${L.longDate(s.session_date)}, ${time(s.start_time)} to ${time(s.end_time)}`, html`<a href="#class-${s.class_id}">Class page</a>`)}
      ${future ? empty('This class has not happened yet. You can take the register on the day.') : s.status === 'cancelled' ? empty('This class was cancelled.') : !people.length ? empty('Nobody is enrolled in this class yet.') : html`<form class="reg" id="register" data-id="${id}">
      ${people.map((p) => html`<fieldset><legend>${p.full_name} <small>${p.student_no}</small></legend><div class="marks">${['present', 'late', 'absent', 'excused'].map((v) => html`<label><input type="radio" name="${p.id}" id="m-${p.id}-${v}" value="${v}" ${had[p.id] === v ? html`checked` : ''}><span>${v[0].toUpperCase() + v.slice(1)}</span></label>`)}</div></fieldset>`)}
      <p class="error" role="alert" style="padding:0"></p><div class="acts" style="margin-top:14px"><button class="btn main">Save register</button>${btn('allPresent', 'Mark the rest present')}</div></form>`}`;
  },

  fees(S, st) {
    const v = st.show || 'open', rows = S.invoices.filter((i) => v === 'all' || (v === 'open' ? i.balance > 0 : v === 'overdue' ? i.late > 0 : v === 'paid' ? i.state === 'paid' : i.state === 'cancelled')).filter((i) => match(st.q, i.student?.full_name, i.invoice_no, i.description)), t = today();
    return html`${head('Fees', null, [can(S, 'invoice') && btn('addInvoice', 'Add a charge', {}, 'main'), btn('exportFees', 'Export')])}
      ${figs([[money(sum(S.invoices, (i) => i.balance)), 'left to collect'], [money(sum(S.invoices.filter((i) => i.late > 0), (i) => i.balance)), 'overdue', true], [money(sum(S.payments.filter((p) => p.paid_on.startsWith(t.slice(0, 7))), (p) => p.amount)), 'received this month']])}
      <div class="filters">${search(st, 'Find by student or invoice')}${pickOne(st, 'show', 'Show', [['open', 'To pay'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['cancelled', 'Cancelled'], ['all', 'All']])}</div>${invoiceTable(S, rows)}
      <section><h2>Latest payments</h2>${table([['Receipt', (p) => btn('receipt', p.receipt_no, { id: p.id }, 'link')], ['Date', (p) => date(p.paid_on)], ['Student', (p) => S.invoices.find((i) => i.id === p.invoice_id)?.student?.full_name], ['Method', (p) => p.method], ['Amount', (p) => money(p.amount), 'num']], S.payments.filter((p) => S.invoices.some((i) => i.id === p.invoice_id)).sort((a, b) => (b.paid_on + b.receipt_no).localeCompare(a.paid_on + a.receipt_no)).slice(0, 10), 'No payments yet.')}</section>`;
  },

  followups(S) {
    const t = today(), due = (i) => i.followup?.next_action_on || i.followup?.promised_on || '', rows = S.invoices.filter((i) => i.late > 0).sort((a, b) => due(a).localeCompare(due(b)) || b.late - a.late), now = rows.filter((i) => due(i) <= t), wait = rows.filter((i) => due(i) > t);
    const list = (r, none) => table([['Student', (i) => btn('openStudent', i.student?.full_name, { id: i.student_id }, 'link')], ['Owes', (i) => money(i.balance), 'num'], ['Late', (i) => tag('overdue', `${i.late} days`)], ['Last contact', (i) => i.followup ? html`${date(i.followup.contacted_on)} by ${i.followup.channel}<br><small>${i.followup.outcome}</small>` : 'Not contacted yet'], ['Promised', (i) => i.followup?.promised_on && html`${date(i.followup.promised_on)} ${i.followup.promised_on < t && tag('overdue', 'missed')}`],
      ['', (i) => html`<div class="acts">${btn('remind', 'Remind', { id: i.id })}${btn('logContact', 'Log contact', { id: i.id })}${btn('takePayment', 'Take payment', { id: i.id })}</div>`, 'do']], r, none);
    return html`${head('Fee follow-up', `${money(sum(rows, (i) => i.balance))} overdue from ${new Set(rows.map((i) => i.student_id)).size} students`, now.length > 0 && btn('compose', 'Remind everyone overdue', { to: 'overdue' }, 'main'))}
      <section><h2>Contact today</h2>${list(now, 'Nobody to chase today.')}</section><section><h2>Waiting on a promise or a later date</h2>${list(wait, 'Nothing waiting.')}</section>`;
  },

  pay(S, st) {
    const wait = S.work_logs.filter((w) => w.status === 'submitted').sort((a, b) => a.work_date.localeCompare(b.work_date)), rate = (id) => S.lecturer_rates.find((r) => r.lecturer_id === id)?.hourly_rate;
    const owed = S.lecturers.map((l) => { const h = sum(S.work_logs.filter((w) => w.lecturer_id === l.id && w.status === 'approved' && !w.payment_id), (w) => w.hours); return { l, h, r: rate(l.id), a: L.round2(h * (rate(l.id) || 0)) }; }).filter((x) => x.l.status === 'active' || x.h);
    const month = today().slice(0, 7);
    return html`${head('Lecturer hours and pay', 'Teaching hours arrive on their own when a register is saved.', btn('logHours', 'Add hours', {}, 'main'))}
      ${figs([[sum(S.work_logs.filter((w) => w.work_date.startsWith(month) && w.status !== 'rejected'), (w) => w.hours), 'hours this month'], [money(sum(owed, (x) => x.a)), 'approved, not yet in a payment'], [money(sum(S.lecturer_payments.filter((p) => p.status === 'to pay'), (p) => p.amount)), 'payments to make']])}
      <section><div class="sec"><h2>Hours to approve</h2>${wait.length > 1 && btn('approveAll', `Approve all ${wait.length}`)}</div>${table([['Lecturer', (w) => S.get('lecturers', w.lecturer_id)?.full_name], ['Date', (w) => date(w.work_date)], ['Work', (w) => `${w.kind}${w.note ? ', ' + w.note : ''}`], ['Hours', (w) => w.hours, 'num'], ['', (w) => html`<div class="acts">${btn('approve', 'Approve', { id: w.id })}${btn('reject', 'Reject', { id: w.id })}</div>`, 'do']], wait, 'No hours are waiting.')}</section>
      <section><h2>Ready to pay</h2>${table([['Lecturer', (x) => x.l.full_name], ['Rate per hour', (x) => html`${x.r == null ? 'Not set' : money(x.r)} ${btn('setRate', 'Change', { id: x.l.id }, 'link')}`], ['Approved hours', (x) => x.h, 'num'], ['Owed', (x) => money(x.a), 'num'], ['', (x) => x.h > 0 && btn('makePayment', 'Create payment', { id: x.l.id }), 'do']], owed)}</section>
      <section><h2>Payments</h2>${payTable(S, [...S.lecturer_payments].sort((a, b) => b.created_at.localeCompare(a.created_at)))}<small>Amounts are hours multiplied by rate, before any tax or National Insurance.</small></section>`;
  },

  costs(S, st) {
    const m = st.month || today().slice(0, 7), rows = S.expenses.filter((e) => e.due_on.startsWith(m)).sort((a, b) => a.due_on.localeCompare(b.due_on)), months = L.lastMonths(12).reverse();
    const next = L.addMonths(today().slice(0, 7) + '-01', 1).slice(0, 7);
    return html`${head('Running costs', L.monthName(m), [btn('addCost', 'Add cost', {}, 'main'), btn('copyCosts', "Copy last month's repeating costs", { m })])}
      <div class="filters">${pickOne({ month: m }, 'month', 'Month', [next, ...months].map((x) => [x, L.monthName(x)]))}</div>
      ${figs([[money(sum(rows, (e) => e.amount)), 'total for the month'], [money(sum(rows.filter((e) => ['rent'].includes(e.category)), (e) => e.amount)), 'rent'], [money(sum(rows.filter((e) => ['electricity', 'gas', 'water', 'internet and phone'].includes(e.category)), (e) => e.amount)), 'utilities'], [money(sum(rows.filter((e) => !e.paid_on), (e) => e.amount)), 'still to pay', rows.some((e) => !e.paid_on && e.due_on < today())]])}
      ${table([['Cost', (e) => html`${e.description} ${e.recurring && html`<small>every month</small>`}`], ['Type', (e) => e.category], ['Supplier', (e) => e.supplier], ['Due', (e) => date(e.due_on)], ['Amount', (e) => money(e.amount), 'num'], ['Status', (e) => tag(e.paid_on ? 'paid' : e.due_on < today() ? 'overdue' : 'unpaid')], ['', (e) => html`<div class="acts">${!e.paid_on && btn('costPaid', 'Mark as paid', { id: e.id })}${btn('editCost', 'Edit', { id: e.id })}</div>`, 'do']], rows, 'No costs for this month yet.')}`;
  },

  messages(S, st) {
    if (['student', 'lecturer'].includes(S.me.role)) return html`${head('Messages', `Between you and ${config.centreName}`, btn('writeIn', 'Write to the centre', {}, 'main'))}<section>${messageList(S, newest(S), 'No messages yet.')}</section>`;
    const box = st.box || 'in', all = newest(S), rows = all.filter((m) => box === 'in' ? m.direction === 'in' : box === 'failed' ? ['failed', 'queued'].includes(m.status) : m.direction === 'out').filter((m) => match(st.q, person(S, m)?.full_name, m.body)), nf = all.filter((m) => ['failed', 'queued'].includes(m.status)).length;
    return html`${head('Messages', 'Email and WhatsApp, to and from students and lecturers', [btn('compose', 'New message', {}, 'main'), can(S, 'teaching') && btn('templates', 'Saved wording')])}
      ${tabs(st, 'box', [['in', 'Received'], ['out', 'Sent'], ['failed', `Not sent${nf ? ` (${nf})` : ''}`]])}<div class="filters">${search(st, 'Find by name or words')}</div><section>${messageList(S, rows.slice(0, 60), 'Nothing here.')}</section>`;
  },

  reports(S) {
    const rows = L.lastMonths(6).map((m) => L.cash(S, m)), c = rows.at(-1), owed = sum(S.invoices.filter((i) => i.late > 0), (i) => i.balance), good = rows.filter((r) => r.net >= 0).length;
    return html`${head('Money in and out', `More came in than went out in ${good} of the last ${rows.length} months`, btn('exportCash', 'Export'))}
      ${figs([[money0(c.in), 'in this month'], [money0(c.out), 'out this month'], [money0(c.net), 'left over', c.net < 0], [money0(owed), 'overdue fees', owed > 0]])}
      <section><div class="key"><span style="--k:var(--in)">Money in</span><span style="--k:var(--out)">Money out</span></div><div class="chart" id="cash" data-rows="${JSON.stringify(rows)}"></div></section>
      ${table([['Month', (r) => L.monthName(r.m)], ['Fees received', (r) => money(r.in), 'num'], ['Running costs', (r) => money(r.costs), 'num'], ['Lecturer pay', (r) => money(r.pay), 'num'], ['Left over', (r) => money(r.net), 'num']], [...rows].reverse())}
      <small>Counts money on the day it was paid. Unpaid fees and bills are not included.</small>
      <section><h2>Fees by course</h2>${table([['Course', (c) => html`${book(c)}${c.title}`], ['Students', (c) => new Set(S.enrolments.filter((e) => e.status === 'active' && e.class?.course_id === c.id).map((e) => e.student_id)).size, 'num'], ['Billed', (c) => money(sum(byCourse(S, c), (i) => i.amount)), 'num'], ['Paid', (c) => money(sum(byCourse(S, c), (i) => i.paid)), 'num'], ['To collect', (c) => money(sum(byCourse(S, c), (i) => i.balance)), 'num']], S.courses)}</section>`;
  },

  team(S) {
    const label = { manager: 'Manager', admin: 'Admin', receptionist: 'Receptionist', accounts: 'Accounts' }, staff = S.profiles.filter((p) => label[p.role]), name = (id) => S.profiles.find((p) => p.id === id)?.full_name || 'System';
    if (S.me.role !== 'manager') return html`${head('Team')}${lecturerList(S)}`;
    return html`${head('Team and access', 'Staff logins, and the lecturers who teach here')}
      <section><div class="sec"><h2>Staff</h2>${btn('inviteStaff', 'Invite staff', {}, 'main')}</div>${table([['Name', (p) => p.full_name], ['Role', (p) => label[p.role]], ['Email', (p) => p.email], ['Status', (p) => tag(p.active ? 'active' : 'disabled')], ['', (p) => p.id !== S.me.id && btn('editStaff', 'Change', { id: p.id }), 'do']], staff)}</section>
      ${lecturerList(S)}
      <section><h2>Money changes, last 14 days</h2>${table([['When', (a) => L.when(a.at)], ['Who', (a) => name(a.actor)], ['What', (a) => `${a.table_name.replace('_', ' ')} ${{ insert: 'added', update: 'changed', delete: 'deleted' }[a.action]}`], ['Record', (a) => { const r = a.new_row || a.old_row || {}; return [r.invoice_no || r.receipt_no || r.description || r.full_name, r.amount && money(r.amount)].filter(Boolean).join(', '); }]], [...S.audit_log].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50), 'No changes recorded yet.')}</section>`;
  },

  // ---------- student and lecturer screens ----------
  mystudent(S) {
    const me = S.students[0]; if (!me) return empty('Your record is not connected yet. Please ask reception.');
    const t = today(), soon = S.sessions.filter((s) => (s.session_date > t || (s.session_date === t && time(s.end_time) > L.timeNow())) && s.status !== 'cancelled'), next = soon[0], rate = L.attendanceRate(S.attendance), due = S.invoices.filter((i) => i.balance > 0);
    return html`${head(`Hello ${me.full_name.split(' ')[0]}`, next ? `Your next class is ${next.class.name}, ${L.longDate(next.session_date)} at ${time(next.start_time)}` : 'You have no classes coming up')}
      ${next && board(S, S.sessions.filter((s) => s.session_date === next.session_date), next.session_date === t)}
      ${figs([rate != null && [rate + '%', 'attendance'], [money(sum(due, (i) => i.balance)), 'left to pay'], due[0] && [date(due[0].due_on), due[0].late > 0 ? 'payment was due' : 'next payment due', due[0].late > 0]].filter(Boolean))}
      <section><h2>Coming up</h2>${table([['Class', (s) => className(s.class)], ['Day', (s) => L.longDate(s.session_date)], ['Time', (s) => `${time(s.start_time)} to ${time(s.end_time)}`], ['Room', (s) => s.class.room], ['Lecturer', (s) => s.class.lecturer?.full_name]], soon.slice(0, 8), 'No classes coming up.')}</section>`;
  },
  myattendance(S) {
    const rows = S.attendance.map((a) => ({ ...a, s: S.get('sessions', a.session_id) })).filter((a) => a.s?.class).sort((a, b) => b.s.session_date.localeCompare(a.s.session_date)), r = L.attendanceRate(rows);
    return html`${head('My attendance', r == null ? null : `${r}% over the last six months`)}${table([['Class', (a) => className(a.s.class)], ['Date', (a) => L.longDate(a.s.session_date)], ['', (a) => tag(a.status)]], rows, 'Your attendance will show here after your first class.')}`;
  },
  myfees(S) {
    return html`${head('My fees', `${money(sum(S.invoices, (i) => i.balance))} left to pay`)}<p class="note">${config.howToPay}</p>${invoiceTable(S, S.invoices, false)}
      <section><h2>Receipts</h2>${table([['Receipt', (p) => btn('receipt', p.receipt_no, { id: p.id }, 'link')], ['Date', (p) => date(p.paid_on)], ['Method', (p) => p.method], ['Amount', (p) => money(p.amount), 'num']], [...S.payments].sort((a, b) => b.paid_on.localeCompare(a.paid_on)), 'No payments yet.')}</section>`;
  },
  mylecturer(S) {
    const t = today(), todays = S.sessions.filter((s) => s.session_date === t), miss = L.missingRegisters(S), next = S.sessions.filter((s) => s.session_date > t && s.status !== 'cancelled').slice(0, 6);
    return html`${head(L.longDate(t), `${todays.length} ${todays.length === 1 ? 'class' : 'classes'} today`)}${board(S, todays)}
      <div class="two"><section><h2>Coming up</h2>${table([['Class', (s) => className(s.class)], ['Day', (s) => L.longDate(s.session_date)], ['Time', (s) => time(s.start_time)], ['Room', (s) => s.class.room]], next, 'No classes coming up.')}</section>
      <section><h2>Registers to finish</h2>${miss.length ? html`<ul class="list">${miss.map((s) => html`<li><span>${s.class.name}<br><small>${L.longDate(s.session_date)}</small></span>${btn('openRegister', 'Take register', { id: s.id })}</li>`)}</ul>` : empty('All done.')}</section></div>`;
  },
  mypay(S) {
    const r = S.lecturer_rates[0]?.hourly_rate, m = today().slice(0, 7), logs = [...S.work_logs].sort((a, b) => b.work_date.localeCompare(a.work_date)), un = logs.filter((w) => !w.payment_id && w.status === 'approved');
    return html`${head('My hours and pay', 'Your teaching hours are added when you save a register. Add marking, preparation and meetings here.', btn('logHours', 'Add hours', {}, 'main'))}
      ${figs([[sum(logs.filter((w) => w.work_date.startsWith(m) && w.status !== 'rejected'), (w) => w.hours), 'hours this month'], [money(sum(un, (w) => w.hours) * (r || 0)), 'approved, not yet paid'], r != null && [money(r), 'per hour']].filter(Boolean))}
      <section><h2>Payments</h2>${payTable(S, S.lecturer_payments)}</section>
      <section><h2>Hours</h2>${table([['Date', (w) => date(w.work_date)], ['Work', (w) => `${w.kind}${w.note ? ', ' + w.note : ''}`], ['Hours', (w) => w.hours, 'num'], ['Status', (w) => tag(w.payment_id ? 'approved' : w.status, w.payment_id ? 'in a payment' : w.status)]], logs.slice(0, 60), 'No hours yet.')}</section>`;
  },
};
const byCourse = (S, c) => S.invoices.filter((i) => i.status !== 'void' && S.enrolments.find((e) => e.id === i.enrolment_id)?.class?.course_id === c.id);

/** Two bars per month, with the exact figures on hover, tap or keyboard focus. */
export function drawCash(el) {
  const rows = JSON.parse(el.dataset.rows), W = el.clientWidth, H = 260, l = 52, b = 26, max = Math.max(...rows.flatMap((r) => [r.in, r.out]), 100);
  const step = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((s) => max / s <= 5) || max / 4, top = Math.ceil(max / step) * step, y = (v) => H - b - ((H - b - 10) * Math.max(v, 0)) / top, w = (W - l) / rows.length, bw = Math.min(28, w / 3);
  const bar = (x, v, c) => v > 0 ? html`<path fill="var(--${c})" d="M${x},${H - b}V${Math.min(y(v) + 4, H - b)}q0,-4 4,-4h${bw - 8}q4,0 4,4V${H - b}z"/>` : '';
  el.innerHTML = html`<svg role="img" aria-label="Money in and out by month. The table below has the figures.">${Array.from({ length: Math.round(top / step) + 1 }, (_, i) => html`<line x1="${l}" x2="${W}" y1="${y(i * step)}" y2="${y(i * step)}" stroke="var(--line)"/><text x="${l - 8}" y="${y(i * step) + 4}" text-anchor="end">${money0(i * step)}</text>`)}
    ${rows.map((r, i) => { const x = l + w * i + w / 2; return html`${bar(x - bw - 1, r.in, 'in')}${bar(x + 1, r.out, 'out')}<text x="${x}" y="${H - 6}" text-anchor="middle">${L.monthShort(r.m)}</text><rect data-i="${i}" tabindex="0" aria-label="${L.monthName(r.m)}: in ${money(r.in)}, out ${money(r.out)}" x="${l + w * i}" y="0" width="${w}" height="${H - b}" fill="transparent"/>`; })}</svg><div class="tip" hidden></div>`;
  const tip = el.querySelector('.tip');
  const show = (e) => { const i = e.target.dataset?.i; tip.hidden = i == null; if (i != null) { const r = rows[i]; tip.textContent = `${L.monthName(r.m)}\nIn ${money(r.in)}\nOut ${money(r.out)}\nLeft over ${money(r.net)}`; tip.style.left = Math.min(Math.max(l + w * i + w / 2, 80), W - 80) + 'px'; tip.style.top = Math.max(y(Math.max(r.in, r.out)) - 6, 92) + 'px'; } };
  el.onpointerover = show; el.onpointerleave = () => { tip.hidden = true; }; el.onfocusin = show; el.onfocusout = () => { tip.hidden = true; };
}
