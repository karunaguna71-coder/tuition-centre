// What each button does. api is Supabase or the demo; refresh() reloads the data and redraws.
import { config } from './config.js';
import { html, form, confirmBox, toast, csv, closeDialog, $ } from './ui.js';
import * as L from './logic.js';
const { today, money, date, addDays, sum } = L;

const go = (h) => { location.hash = h; };
const opt = (rows, label) => rows.map((r) => [r.id, label(r)]);
const none = [['', 'Choose']];
const METHODS = ['card', 'cash', 'bank transfer', 'other'].map((x) => [x, x[0].toUpperCase() + x.slice(1)]);
const CATS = ['rent', 'electricity', 'gas', 'water', 'internet and phone', 'insurance', 'supplies', 'marketing', 'software', 'repairs', 'other'].map((x) => [x, x[0].toUpperCase() + x.slice(1)]);

const studentFields = (s = {}) => [
  { name: 'full_name', label: 'Full name', required: true, value: s.full_name, wide: true },
  { name: 'date_of_birth', label: 'Date of birth', type: 'date', required: true, value: s.date_of_birth, max: L.addMonths(today(), -192), hint: 'Students must be 16 or over' },
  { name: 'phone', label: 'Mobile', type: 'tel', value: s.phone, hint: 'For example 07700 900123' },
  { name: 'email', label: 'Email', type: 'email', value: s.email, wide: true }, { name: 'address', label: 'Address', value: s.address, wide: true },
  { name: 'emergency_name', label: 'Emergency contact', value: s.emergency_name, hint: 'Parent or guardian if under 18' }, { name: 'emergency_phone', label: 'Their phone', type: 'tel', value: s.emergency_phone },
  { name: 'email_ok', label: 'Agrees to email', type: 'checkbox', value: s.email_ok ?? true }, { name: 'whatsapp_ok', label: 'Agrees to WhatsApp', type: 'checkbox', value: s.whatsapp_ok },
  s.id && { name: 'status', label: 'Status', type: 'select', required: true, value: s.status, options: [['active', 'Active'], ['paused', 'Paused'], ['left', 'Left']] },
  { name: 'notes', label: 'Notes', type: 'textarea', value: s.notes, wide: true },
].filter(Boolean);
const lecturerFields = (l = {}) => [
  { name: 'full_name', label: 'Full name', required: true, value: l.full_name, wide: true }, { name: 'subjects', label: 'Subjects', value: l.subjects, wide: true },
  { name: 'email', label: 'Email', type: 'email', value: l.email }, { name: 'phone', label: 'Mobile', type: 'tel', value: l.phone },
  { name: 'email_ok', label: 'Agrees to email', type: 'checkbox', value: l.email_ok ?? true }, { name: 'whatsapp_ok', label: 'Agrees to WhatsApp', type: 'checkbox', value: l.whatsapp_ok },
  l.id && { name: 'status', label: 'Status', type: 'select', required: true, value: l.status, options: [['active', 'Active'], ['left', 'Left']] },
].filter(Boolean);
const courseFields = (c = {}) => [{ name: 'title', label: 'Course name', required: true, value: c.title, wide: true }, { name: 'code', label: 'Short code', required: true, value: c.code }, { name: 'fee', label: 'Full fee', type: 'number', min: 0, step: '0.01', required: true, value: c.fee },
  { name: 'description', label: 'Description', type: 'textarea', value: c.description, wide: true }, { name: 'active', label: 'Offered now', type: 'checkbox', value: c.active ?? true }];
const classFields = (S, c = {}) => [
  { name: 'course_id', label: 'Course', type: 'select', required: true, value: c.course_id, options: [...none, ...opt(S.courses.filter((x) => x.active || x.id === c.course_id), (x) => x.title)] }, { name: 'name', label: 'Class name', required: true, value: c.name, hint: 'For example Maths evening' },
  { name: 'lecturer_id', label: 'Lecturer', type: 'select', value: c.lecturer_id, options: [['', 'Not set yet'], ...opt(S.lecturers.filter((x) => x.status === 'active' || x.id === c.lecturer_id), (x) => x.full_name)] }, { name: 'room', label: 'Room', value: c.room },
  { name: 'weekdays', label: 'Days', type: 'days', required: true, options: L.DAYS, value: c.weekdays || [], wide: true },
  { name: 'start_time', label: 'Starts at', type: 'time', required: true, value: c.start_time?.slice(0, 5) }, { name: 'end_time', label: 'Ends at', type: 'time', required: true, value: c.end_time?.slice(0, 5) },
  { name: 'start_date', label: 'First day', type: 'date', required: true, value: c.start_date }, { name: 'end_date', label: 'Last day', type: 'date', required: true, value: c.end_date },
  { name: 'capacity', label: 'Places', type: 'number', min: 1, step: 1, required: true, value: c.capacity || 12 }, c.id && { name: 'status', label: 'Status', type: 'select', required: true, value: c.status, options: [['open', 'Open'], ['closed', 'Closed']] },
].filter(Boolean);
const checkClass = (v) => { if (!v.weekdays.length) throw new Error('Choose at least one day'); if (v.end_time <= v.start_time) throw new Error('The class must end after it starts'); if (v.end_date < v.start_date) throw new Error('The last day must be after the first day'); return v; };
const costFields = (e = {}) => [{ name: 'category', label: 'Type', type: 'select', required: true, value: e.category, options: CATS }, { name: 'amount', label: 'Amount', type: 'number', min: 0.01, step: '0.01', required: true, value: e.amount }, { name: 'description', label: 'Description', required: true, value: e.description, wide: true },
  { name: 'supplier', label: 'Supplier', value: e.supplier }, { name: 'due_on', label: 'Due', type: 'date', required: true, value: e.due_on || today() }, { name: 'paid_on', label: 'Paid on', type: 'date', max: today(), value: e.paid_on }, { name: 'recurring', label: 'Repeats every month', type: 'checkbox', value: e.recurring }];
const people = (v) => ({ ...v, phone: L.phone(v.phone) });

export function makeActions(api, get, refresh) {
  const S = () => get(), inv = (id) => S().invoices.find((i) => i.id === id);
  const done = (msg) => async () => { await refresh(); return msg; };
  const quick = async (work, msg) => { try { await work(); await refresh(); toast(msg); } catch (e) { toast(e.message, true); } };

  function audience(to) {
    const s = S(), active = s.students.filter((x) => x.status === 'active');
    if (to === 'students') return active; if (to === 'lecturers') return s.lecturers.filter((x) => x.status === 'active');
    if (to === 'overdue') { const ids = new Set(s.invoices.filter((i) => i.late > 0).map((i) => i.student_id)); return s.students.filter((x) => ids.has(x.id)); }
    if (to.startsWith('class:')) return s.classes.find((c) => c.id === to.slice(6))?.roster || [];
    return [...s.students, ...s.lecturers].filter((x) => x.id === to);
  }
  // Fills in {name}, and for fees {balance}, {invoice} and {due}.
  function fill(text, p, only) {
    const late = only ? [only] : S().invoices.filter((i) => i.student_id === p.id && i.balance > 0 && i.late >= 0).sort((a, b) => b.late - a.late);
    const list = late.length ? late : S().invoices.filter((i) => i.student_id === p.id && i.balance > 0).slice(0, 1);
    const v = { name: p.full_name.split(' ')[0], balance: money(sum(list, (i) => i.balance)), invoice: list.map((i) => i.invoice_no).join(', '), due: list[0] ? date(list[0].due_on) : '' };
    return text.replace(/\{(name|balance|invoice|due)\}/g, (_, k) => v[k]);
  }
  async function send({ to, channel, subject, body }, only) {
    const everyone = audience(to), ok = everyone.filter((p) => channel === 'portal' || (channel === 'email' ? p.email && p.email_ok : p.phone && p.whatsapp_ok)), isL = new Set(S().lecturers.map((l) => l.id));
    if (/\{(balance|invoice|due)\}/.test(subject + body) && ok.some((p) => !S().invoices.some((i) => i.student_id === p.id && i.balance > 0))) throw new Error('This wording mentions fees, but someone on the list has nothing to pay. Send it to "Everyone with overdue fees" instead.');
    if (!everyone.length) throw new Error('There is nobody in that group');
    if (!ok.length) throw new Error(`${everyone.length === 1 ? 'This person has' : 'These people have'} no ${channel === 'email' ? 'email address' : 'mobile number'} saved or ${everyone.length === 1 ? 'has' : 'have'} not agreed to ${channel === 'email' ? 'email' : 'WhatsApp'}`);
    const rows = await api.insert('messages', ok.map((p) => ({ channel, subject: fill(subject || '', p, only) || null, body: fill(body, p, only), [isL.has(p.id) ? 'lecturer_id' : 'student_id']: p.id })));
    const skipped = everyone.length - ok.length, tail = skipped ? ` ${skipped} skipped: no contact details or not agreed.` : '';
    if (channel === 'portal') return `Posted for ${ok.length}.${tail}`;
    let failed = 0, sent = 0, why = '';
    for (let i = 0; i < rows.length; i += 50) {
      try { const r = await api.invoke('send-messages', { ids: rows.slice(i, i + 50).map((x) => x.id) }); sent += r.sent; failed += r.failed; } catch (e) { failed += Math.min(50, rows.length - i); why = ' ' + e.message; }
    }
    if (api.demo) return `Demo: ${sent} messages would be sent.${tail}`;
    return failed ? `${sent} sent, ${failed} not sent. See Messages, Not sent.${why}` : `${sent} sent.${tail}`;
  }

  function compose({ id, to = id || '', text, subject, channel, invoice, title = 'New message', reply }) {
    const s = S(), tpl = s.message_templates, only = invoice && inv(invoice), re = reply && s.messages.find((m) => m.id === reply);
    form({
      title, action: 'Send message',
      fields: [
        { name: 'to', label: 'To', type: 'select', required: true, value: to, wide: true, options: [...none, ['overdue', 'Everyone with overdue fees'], ['students', 'All active students'], ['lecturers', 'All lecturers'], ...s.classes.filter((c) => c.status === 'open').map((c) => ['class:' + c.id, 'Class: ' + c.name]), ...opt(s.students, (x) => `${x.full_name} (student)`), ...opt(s.lecturers, (x) => `${x.full_name} (lecturer)`)] },
        { name: 'channel', label: 'Send by', type: 'select', required: true, value: channel || re?.channel || 'email', options: [['email', 'Email'], ['whatsapp', 'WhatsApp'], ['portal', 'Website only']] },
        { name: 'template', label: 'Start from saved wording', type: 'select', options: [['', 'None'], ...opt(tpl, (t) => t.name)] },
        { name: 'subject', label: 'Subject', value: subject, wide: true, hint: 'Used for email and the website' },
        { name: 'body', label: 'Message', type: 'textarea', rows: 6, required: true, value: text, wide: true, hint: 'You can use {name}, {balance}, {invoice} and {due}' },
      ],
      onOpen: (f) => { f.template.onchange = () => { const t = tpl.find((x) => x.id === f.template.value); if (t) { f.subject.value = t.subject; f.body.value = t.body; } }; },
      save: async (v) => { const m = await send(v, v.to === to ? only : null); if (re) await api.update('messages', re.id, { status: 'handled' }); await refresh(); return m; },
    });
  }

  function takePayment(id) {
    const i = inv(id);
    form({ title: `Payment from ${i.student.full_name}`, action: 'Record payment', fields: [{ type: 'note', text: `${i.invoice_no}, ${i.description}. ${money(i.balance)} left to pay.` },
      { name: 'amount', label: 'Amount', type: 'number', min: 0.01, max: i.balance, step: '0.01', required: true, value: i.balance }, { name: 'method', label: 'Paid by', type: 'select', required: true, options: METHODS }, { name: 'paid_on', label: 'Date', type: 'date', max: today(), required: true, value: today() }, { name: 'reference', label: 'Reference' }],
      save: async (v) => { const [p] = await api.insert('payments', [{ invoice_id: id, ...v }]); await refresh(); return `Payment recorded. Receipt ${p.receipt_no}.`; } });
  }

  return {
    openStudent: ({ id }) => go('student-' + id), openClass: ({ id }) => go('class-' + id), openRegister: ({ id }) => go('register-' + id),
    addStudent: () => form({ title: 'Register student', action: 'Register student', fields: studentFields(), save: async (v) => { const [s] = await api.insert('students', [people(v)]); await refresh(); go('student-' + s.id); return `${s.full_name} registered as ${s.student_no}.`; } }),
    editStudent: ({ id }) => form({ title: 'Edit student', action: 'Save changes', fields: studentFields(S().get('students', id)), save: async (v) => { await api.update('students', id, people(v)); return done('Changes saved.')(); } }),
    enrol: ({ id }) => {
      const s = S(), mine = new Set(s.enrolments.filter((e) => e.student_id === id && e.status !== 'withdrawn').map((e) => e.class_id)), open = s.classes.filter((c) => c.status === 'open' && !mine.has(c.id) && c.end_date >= today());
      if (!open.length) return toast('There are no other open classes.', true);
      form({ title: `Enrol ${s.get('students', id).full_name}`, action: 'Enrol student', fields: [
        { name: 'p_class', label: 'Class', type: 'select', required: true, wide: true, options: [...none, ...open.map((c) => [c.id, `${c.name}, ${c.course.title} (${c.capacity - c.roster.length} places left)`])] },
        { name: 'p_fee', label: 'Agreed fee', type: 'number', min: 0, step: '0.01', required: true, hint: 'Reception cannot go below the course price' }, { name: 'p_instalments', label: 'Monthly payments', type: 'select', required: true, value: 1, options: [1, 2, 3, 4, 5, 6, 9, 12].map((n) => [n, n === 1 ? 'Pay in full' : `${n} payments`]) },
        { name: 'p_first_due', label: 'First payment due', type: 'date', required: true, value: today() }],
      onOpen: (f) => { f.p_class.onchange = () => { f.p_fee.value = s.classes.find((c) => c.id === f.p_class.value)?.course.fee ?? ''; }; },
      save: async (v) => { await api.rpc('enrol_student', { p_student: id, ...v, p_instalments: +v.p_instalments }); return done('Enrolled, and the fee has been raised.')(); } });
    },
    withdraw: ({ id }) => confirmBox('Withdraw from class', 'They will come off the register. Any unpaid fees stay until accounts or a manager cancels them.', 'Withdraw student', async () => { await api.update('enrolments', id, { status: 'withdrawn' }); return done('Student withdrawn.')(); }),
    invite: ({ id, role }) => { const p = S().get(role + 's', id); confirmBox(`Invite ${p.full_name}`, p.email ? `An email will go to ${p.email} with a link to set a password. They will see only their own information.` : 'Add an email address first.', 'Send invitation', async () => { await api.invoke('invite-user', { role, person_id: id }); return done('Invitation sent.')(); }); },

    addCourse: () => form({ title: 'Add course', action: 'Add course', fields: courseFields(), save: async (v) => { await api.insert('courses', [v]); return done('Course added.')(); } }),
    editCourse: ({ id }) => form({ title: 'Edit course', action: 'Save changes', fields: courseFields(S().get('courses', id)), save: async (v) => { await api.update('courses', id, v); return done('Changes saved.')(); } }),
    addClass: () => S().courses.length ? form({ title: 'Add class', action: 'Add class', fields: classFields(S()), save: async (v) => { await api.insert('classes', [checkClass(v)]); return done('Class added, with a register for every date.')(); } }) : toast('Add a course first.', true),
    editClass: ({ id }) => form({ title: 'Edit class', action: 'Save changes', fields: [{ type: 'note', text: 'Changing days or times updates future dates only. Registers already taken stay as they are.' }, ...classFields(S(), S().get('classes', id))], save: async (v) => { await api.update('classes', id, checkClass(v)); return done('Changes saved.')(); } }),
    cancelSession: ({ id }) => { const s = S().get('sessions', id); confirmBox('Cancel this class?', `${s.class.name} on ${L.longDate(s.session_date)}. You can message the class next.`, 'Cancel class', async () => {
      await api.update('sessions', id, { status: 'cancelled' }); await refresh();
      if (s.class.roster.length) setTimeout(() => compose({ to: 'class:' + s.class_id, title: 'Tell the class', subject: 'Class cancelled', text: `Hello {name}, ${s.class.name} on ${L.longDate(s.session_date)} at ${L.time(s.start_time)} has been cancelled. We are sorry for the short notice.` })); return 'Class cancelled.'; }); },

    goToday: () => 'today', allPresent: () => { document.querySelectorAll('#register fieldset').forEach((f) => { if (!$(':checked', f)) $('[value=present]', f).checked = true; }); },
    async saveRegister(el) {
      const err = $('.error', el), marks = Object.fromEntries(new FormData(el)), total = el.querySelectorAll('fieldset').length, n = Object.keys(marks).length;
      if (n < total) { err.textContent = `Mark everyone first. ${total - n} left.`; return; }
      try { await api.rpc('save_register', { p_session: el.dataset.id, p_marks: marks }); await refresh(); toast('Register saved.'); go(S().me.role === 'lecturer' ? 'mylecturer' : 'registers'); } catch (e) { err.textContent = e.message; }
    },

    takePayment: ({ id }) => takePayment(id),
    findPayment: () => { const open = S().invoices.filter((i) => i.balance > 0).sort((a, b) => a.student.full_name.localeCompare(b.student.full_name)); if (!open.length) return toast('There are no fees to pay.'); form({ title: 'Take payment', action: 'Next', fields: [{ name: 'id', label: 'Which fee?', type: 'select', required: true, wide: true, options: [...none, ...open.map((i) => [i.id, `${i.student.full_name}, ${money(i.balance)}, ${i.description}`])] }], save: (v) => { setTimeout(() => takePayment(v.id)); } }); },
    openInvoice: ({ id }) => {
      const i = inv(id), r = S().me.role, fin = ['manager', 'accounts'].includes(r), log = S().fee_followups.filter((f) => f.invoice_id === id);
      form({ title: i.invoice_no, fields: [{ type: 'note', text: html`<b>${i.student?.full_name}</b><br>${i.description}<br>${money(i.amount)}, due ${date(i.due_on)}. ${i.status === 'void' ? 'Cancelled.' : `${money(i.balance)} left to pay.`}` },
        { type: 'note', text: i.payments.length ? i.payments.map((p) => html`${date(p.paid_on)}: ${money(p.amount)} by ${p.method}, ${p.receipt_no}<br>`) : 'No payments yet.' }, log.length && { type: 'note', text: log.map((f) => html`${date(f.contacted_on)}, ${f.channel}: ${f.outcome}<br>`) },
        fin && i.status === 'open' && { type: 'note', text: html`<span class="acts"><button type="button" class="btn" data-act="cancelInvoice" data-id="${id}">Cancel this fee</button>${i.paid > 0 && html`<button type="button" class="btn" data-act="refund" data-id="${id}">Refund</button>`}</span>` }] });
    },
    cancelInvoice: ({ id }) => confirmBox('Cancel this fee?', `${inv(id).invoice_no} will no longer be owed. It stays on record as cancelled.`, 'Cancel fee', async () => { await api.update('invoices', id, { status: 'void' }); return done('Fee cancelled.')(); }),
    refund: ({ id }) => { const i = inv(id); form({ title: 'Record a refund', action: 'Record refund', danger: true, fields: [{ type: 'note', text: `This records money you have given back. It does not move any money. Paid so far: ${money(i.paid)}.` }, { name: 'amount', label: 'Amount', type: 'number', min: 0.01, max: i.paid, step: '0.01', required: true }, { name: 'method', label: 'Refunded by', type: 'select', required: true, options: METHODS }, { name: 'paid_on', label: 'Date', type: 'date', required: true, max: today(), value: today() }, { name: 'reference', label: 'Reason', required: true }], save: async (v) => { await api.insert('payments', [{ invoice_id: id, ...v, amount: -v.amount }]); return done('Refund recorded.')(); } }); },
    addInvoice: ({ id }) => form({ title: 'Add a charge', action: 'Add charge', fields: [{ name: 'student_id', label: 'Student', type: 'select', required: true, value: id, wide: true, options: [...none, ...opt(S().students, (s) => s.full_name)] }, { name: 'description', label: 'What for', required: true, wide: true, hint: 'For example exam entry or textbook' }, { name: 'amount', label: 'Amount', type: 'number', min: 0.01, step: '0.01', required: true }, { name: 'due_on', label: 'Due', type: 'date', required: true, value: addDays(today(), 14) }], save: async (v) => { await api.insert('invoices', [v]); return done('Charge added.')(); } }),
    receipt: ({ id }) => { const p = S().payments.find((x) => x.id === id), i = inv(p.invoice_id); form({ title: `${p.amount < 0 ? 'Refund' : 'Receipt'} ${p.receipt_no}`, fields: [{ type: 'note', text: html`<b>${config.centreName}</b><br>${i.student?.full_name}, ${i.student?.student_no}<br>${date(p.paid_on)}<br><br>${i.description} (${i.invoice_no})<br><b>${money(p.amount)}</b> by ${p.method}${p.reference && `, ref ${p.reference}`}<br>${money(i.balance)} left to pay on this invoice` }, !api.demo && { type: 'note', text: html`<button type="button" class="btn" data-act="print">Print</button>` }] }); },
    print: () => window.print(),
    logContact: ({ id }) => { const i = inv(id); form({ title: `Contact with ${i.student.full_name}`, action: 'Save contact', fields: [{ name: 'channel', label: 'How', type: 'select', required: true, options: [['phone', 'Phone'], ['in person', 'In person'], ['whatsapp', 'WhatsApp'], ['email', 'Email']] }, { name: 'promised_on', label: 'Promised to pay on', type: 'date' }, { name: 'outcome', label: 'What was said', type: 'textarea', required: true, wide: true }, { name: 'next_action_on', label: 'Chase again on', type: 'date', value: addDays(today(), 7) }], save: async (v) => { await api.insert('fee_followups', [{ invoice_id: id, ...v }]); return done('Contact saved.')(); } }); },
    remind: ({ id }) => { const i = inv(id), t = S().message_templates.find((x) => x.name === 'Fee reminder'); compose({ to: i.student_id, invoice: id, channel: i.student.whatsapp_ok && i.student.phone ? 'whatsapp' : 'email', title: 'Send fee reminder', subject: t?.subject || 'Fee reminder', text: t?.body || 'Hello {name}, {balance} was due on {due}.' }); },

    addLecturer: () => form({ title: 'Add lecturer', action: 'Add lecturer', fields: lecturerFields(), save: async (v) => { await api.insert('lecturers', [people(v)]); return done('Lecturer added. Accounts can now set their hourly rate.')(); } }),
    editLecturer: ({ id }) => form({ title: 'Edit lecturer', action: 'Save changes', fields: lecturerFields(S().get('lecturers', id)), save: async (v) => { await api.update('lecturers', id, people(v)); return done('Changes saved.')(); } }),
    logHours: () => { const s = S(), mine = s.me.role === 'lecturer'; form({ title: 'Add hours', action: 'Add hours', fields: [!mine && { name: 'lecturer_id', label: 'Lecturer', type: 'select', required: true, wide: true, options: [...none, ...opt(s.lecturers, (l) => l.full_name)] }, { name: 'work_date', label: 'Date', type: 'date', required: true, max: today(), value: today() }, { name: 'hours', label: 'Hours', type: 'number', min: 0.25, max: 16, step: 0.25, required: true }, { name: 'kind', label: 'Work', type: 'select', required: true, options: ['marking', 'preparation', 'meeting', 'teaching', 'other'].map((x) => [x, x[0].toUpperCase() + x.slice(1)]) }, { name: 'note', label: 'Note' }], save: async (v) => { await api.insert('work_logs', [{ ...(mine ? { lecturer_id: s.lecturers[0].id } : {}), ...v }]); return done('Hours added. They now need approval.')(); } }); },
    approve: ({ id }) => quick(() => api.update('work_logs', id, { status: 'approved' }), 'Hours approved.'), reject: ({ id }) => quick(() => api.update('work_logs', id, { status: 'rejected' }), 'Hours rejected.'),
    approveAll: () => { const w = S().work_logs.filter((x) => x.status === 'submitted'); confirmBox('Approve all hours?', `${sum(w, (x) => x.hours)} hours from ${new Set(w.map((x) => x.lecturer_id)).size} lecturers.`, 'Approve all', async () => { for (const x of w) await api.update('work_logs', x.id, { status: 'approved' }); return done('All hours approved.')(); }); },
    setRate: ({ id }) => form({ title: `Rate for ${S().get('lecturers', id).full_name}`, action: 'Save rate', fields: [{ name: 'rate', label: 'Pay per hour', type: 'number', min: 0, step: '0.01', required: true, value: S().lecturer_rates.find((r) => r.lecturer_id === id)?.hourly_rate }, { type: 'note', text: 'Used for payments you create from now on.' }], save: async (v) => { await api.setRate(id, v.rate); return done('Rate saved.')(); } }),
    makePayment: ({ id }) => { const w = S().work_logs.filter((x) => x.lecturer_id === id && x.status === 'approved' && !x.payment_id).map((x) => x.work_date).sort(); form({ title: `Payment for ${S().get('lecturers', id).full_name}`, action: 'Create payment', fields: [{ type: 'note', text: 'Collects approved hours between these dates. You mark it as paid after you send the money.' }, { name: 'p_from', label: 'From', type: 'date', required: true, value: w[0] }, { name: 'p_to', label: 'To', type: 'date', required: true, value: w.at(-1) }], save: async (v) => { await api.rpc('create_lecturer_payment', { p_lecturer: id, ...v }); return done('Payment created. It is in the Payments list to mark as paid.')(); } }); },
    markPayPaid: ({ id }) => { const p = S().lecturer_payments.find((x) => x.id === id); form({ title: 'Mark as paid', action: 'Mark as paid', fields: [{ type: 'note', text: `${money(p.amount)} to ${S().get('lecturers', p.lecturer_id).full_name}. This cannot be changed afterwards.` }, { name: 'paid_on', label: 'Paid on', type: 'date', required: true, max: today(), value: today() }, { name: 'reference', label: 'Bank reference' }], save: async (v) => { await api.update('lecturer_payments', id, { status: 'paid', ...v }); return done('Marked as paid.')(); } }); },

    addCost: () => form({ title: 'Add cost', action: 'Add cost', fields: costFields(), save: async (v) => { await api.insert('expenses', [v]); return done('Cost added.')(); } }),
    editCost: ({ id }) => { const e = S().expenses.find((x) => x.id === id); form({ title: 'Edit cost', action: 'Save changes', fields: [...costFields(e), !e.paid_on && { type: 'note', text: html`<button type="button" class="btn" data-act="deleteCost" data-id="${id}">Delete this cost</button>` }], save: async (v) => { await api.update('expenses', id, v); return done('Changes saved.')(); } }); },
    deleteCost: ({ id }) => confirmBox('Delete this cost?', 'It will be removed from the list.', 'Delete cost', async () => { await api.remove('expenses', id); return done('Cost deleted.')(); }),
    costPaid: ({ id }) => quick(() => api.update('expenses', id, { paid_on: today() }), 'Marked as paid today.'),
    copyCosts: ({ m }) => quick(async () => { const n = await api.rpc('copy_recurring_expenses', { p_month: m + '-01' }); if (!n) throw new Error('Nothing to copy. This month already has them, or last month has none.'); }, 'Repeating costs added. Check the amounts.'),

    compose, handled: ({ id }) => quick(() => api.update('messages', id, { status: 'handled' }), 'Marked as dealt with.'), sentByHand: ({ id }) => quick(() => api.rpc('mark_sent_by_hand', { p_message: id }), 'Marked as sent.'),
    writeIn: () => form({ title: 'Write to the centre', action: 'Send message', fields: [{ name: 'subject', label: 'Subject', wide: true }, { name: 'body', label: 'Message', type: 'textarea', rows: 6, required: true, wide: true }], save: async (v) => { const s = S(), l = s.me.role === 'lecturer'; await api.insert('messages', [{ direction: 'in', channel: 'portal', ...v, [l ? 'lecturer_id' : 'student_id']: (l ? s.lecturers : s.students)[0].id }]); return done('Message sent to the centre.')(); } }),
    templates: () => form({ title: 'Saved wording', action: 'Next', fields: [{ name: 'id', label: 'Which one?', type: 'select', required: true, wide: true, options: [['new', 'Add new wording'], ...opt(S().message_templates, (t) => t.name)] }], save: (v) => { const t = S().message_templates.find((x) => x.id === v.id); setTimeout(() => form({ title: t ? 'Edit wording' : 'New wording', action: 'Save wording', fields: [{ name: 'name', label: 'Name', required: true, value: t?.name }, { name: 'subject', label: 'Subject', required: true, value: t?.subject }, { name: 'body', label: 'Message', type: 'textarea', rows: 6, required: true, value: t?.body, wide: true, hint: 'You can use {name}, {balance}, {invoice} and {due}' }], save: async (x) => { if (t) await api.update('message_templates', t.id, x); else await api.insert('message_templates', [x]); return done('Wording saved.')(); } })); } }),

    inviteStaff: () => form({ title: 'Invite someone', action: 'Send invitation', fields: [{ name: 'full_name', label: 'Full name', required: true }, { name: 'role', label: 'Role', type: 'select', required: true, options: [['receptionist', 'Receptionist'], ['lecturer', 'Lecturer'], ['admin', 'Admin'], ['accounts', 'Accounts'], ['manager', 'Manager']] }, { name: 'email', label: 'Email', type: 'email', required: true, wide: true }], save: async (v) => {
      if (v.role !== 'lecturer') { await api.invoke('invite-user', v); return done('Invitation sent.')(); }
      if (S().lecturers.some((l) => l.email?.toLowerCase() === v.email.toLowerCase())) throw new Error('This lecturer is already on the Lecturers page. Use the Invite button next to their name.');
      const [l] = await api.insert('lecturers', [{ full_name: v.full_name, email: v.email }]);
      let msg = 'Lecturer added and invitation sent.';
      try { await api.invoke('invite-user', { role: 'lecturer', person_id: l.id }); } catch (e) { msg = `Lecturer added, but the invitation was not sent: ${e.message}`; }
      await refresh(); go('lecturers'); return msg;
    } }),
    editStaff: ({ id }) => { const p = S().profiles.find((x) => x.id === id); form({ title: p.full_name, action: 'Save changes', fields: [{ name: 'role', label: 'Role', type: 'select', required: true, value: p.role, options: [['receptionist', 'Receptionist'], ['admin', 'Admin'], ['accounts', 'Accounts'], ['manager', 'Manager']] }, { name: 'active', label: 'Can sign in', type: 'checkbox', value: p.active }], save: async (v) => { await api.update('profiles', id, v); return done('Changes saved.')(); } }); },

    exportStudents: () => csv('students', [['Number', (s) => s.student_no], ['Name', (s) => s.full_name], ['Email', (s) => s.email], ['Phone', (s) => s.phone], ['Status', (s) => s.status]], S().students, api.demo),
    exportFees: () => csv('fees', [['Invoice', (i) => i.invoice_no], ['Student', (i) => i.student?.full_name], ['For', (i) => i.description], ['Due', (i) => i.due_on], ['Amount', (i) => i.amount], ['Paid', (i) => i.paid], ['Balance', (i) => i.balance], ['Status', (i) => i.state]], S().invoices, api.demo),
    exportCash: () => csv('money-in-and-out', [['Month', (r) => r.m], ['In', (r) => r.in], ['Running costs', (r) => r.costs], ['Lecturer pay', (r) => r.pay], ['Left over', (r) => r.net]], L.lastMonths(12).map((m) => L.cash(S(), m)), api.demo),
    closeDialog,
  };
}
