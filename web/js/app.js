// Starts the site: sign in, choose the screens for the person's role, draw them, and pass clicks on.
import { config } from './config.js';
import { connect } from './supabase.js';
import { connectDemo } from './demo.js';
import { index, missingRegisters } from './logic.js';
import { html, $, toast } from './ui.js';
import { views, drawCash } from './views.js';
import { makeActions } from './actions.js';

const NAV = {
  manager: ['today', 'students', 'classes', 'registers', 'fees', 'followups', 'pay', 'costs', 'messages', 'reports', 'team'],
  admin: ['today', 'students', 'classes', 'registers', 'fees', 'messages', 'team'],
  receptionist: ['today', 'students', 'classes', 'registers', 'fees', 'followups', 'messages'],
  accounts: ['today', 'fees', 'followups', 'pay', 'costs', 'reports', 'students', 'messages'],
  lecturer: ['mylecturer', 'classes', 'registers', 'mypay', 'messages'],
  student: ['mystudent', 'myattendance', 'myfees', 'messages'],
};
const DETAIL = { student: ['manager', 'admin', 'receptionist', 'accounts'], class: ['manager', 'admin', 'receptionist', 'accounts', 'lecturer', 'student'], register: ['manager', 'admin', 'receptionist', 'lecturer'] };
const LABEL = { today: 'Today', students: 'Students', classes: 'Classes', registers: 'Registers', fees: 'Fees', followups: 'Fee follow-up', pay: 'Hours and pay', costs: 'Running costs', messages: 'Messages', lecturers: 'Lecturers', reports: 'Money report', team: 'Team', mylecturer: 'Today', mypay: 'My hours and pay', mystudent: 'My classes', myattendance: 'Attendance', myfees: 'Fees' };
const ROLE = { manager: 'Manager', admin: 'Admin', receptionist: 'Receptionist', accounts: 'Accounts', lecturer: 'Lecturer', student: 'Student' };
const PARENT = { student: 'students', class: 'classes', register: 'registers' };
// Shown under Team in the menu while Team is open.
const teamMenu = () => (me.role === 'manager' ? [['team', 'Staff'], ['lecturers', 'Lecturers']] : [['lecturers', 'Lecturers']]);

const app = $('#app');
let api, me, S, actions, state = {}, shown;

function route() {
  const h = location.hash.slice(1), i = h.indexOf('-'), page = i < 0 ? h : h.slice(0, i), id = i < 0 ? null : h.slice(i + 1), nav = NAV[me.role];
  if (id && DETAIL[page]?.includes(me.role)) return [page, id];
  if (nav.includes('team') && (h === 'lecturers' || (h === 'team' && me.role !== 'manager'))) return ['lecturers', null];
  return [nav.includes(h) ? h : nav[0], null];
}

function draw() {
  const [page, id] = route(), nav = NAV[me.role], active = document.activeElement?.id, caret = document.activeElement?.selectionStart;
  const inTeam = page === 'team' || page === 'lecturers', key = page + id; if (key !== shown) { state = {}; scrollTo(0, 0); }
  const count = { messages: ['student', 'lecturer'].includes(me.role) ? 0 : S.messages.filter((m) => m.status === 'received').length, followups: S.invoices.filter((i) => i.late > 0).length, registers: missingRegisters(S).length, pay: S.work_logs.filter((w) => w.status === 'submitted').length };
  app.innerHTML = html`${api.demo && html`<div class="demo"><span><b>Demo.</b> Everyone here is made up, and nothing is saved or sent.</span><label for="as">View as</label><select id="as">${Object.entries(ROLE).map(([r, l]) => html`<option value="${r}" ${r === me.role ? html`selected` : ''}>${l}</option>`)}</select></div>`}
    <div class="frame"><div class="side"><div class="name">${config.centreName}</div><nav aria-label="Main">${nav.map((n) => n === 'team' ? html`<a href="#team" class="group" aria-expanded="${String(inTeam)}">Team<i aria-hidden="true"></i></a>${inTeam && teamMenu().map(([p, l]) => html`<a href="#${p}" class="sub" ${p === page ? html`aria-current="page"` : ''}>${l}</a>`)}` : html`<a href="#${n}" ${n === page || (PARENT[page] === n && id) ? html`aria-current="page"` : ''}>${LABEL[n]}${count[n] > 0 && html`<b>${count[n]}</b>`}</a>`)}</nav>
    <div class="who"><span>${me.full_name}<br>${ROLE[me.role]}</span>${!api.demo && html`<div><button type="button" id="out">Sign out</button></div>`}</div></div><main id="main">${views[page](S, state, id)}</main></div>`;
  shown = key; document.title = `${LABEL[page] || LABEL[PARENT[page]]}, ${config.centreName}`;
  const chart = $('#cash'); if (chart) drawCash(chart);
  if (active) { const el = document.getElementById(active); el?.focus(); if (caret != null && el?.type === 'search') el.setSelectionRange(caret, caret); }
  $('nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
async function refresh() { const d = await api.load(me.role); d.me = me; S = index(d); draw(); }

app.addEventListener('input', (e) => { const f = e.target.dataset.filter; if (f && (e.target.type !== 'date' || e.target.value)) { state[f] = e.target.value; draw(); } });
app.addEventListener('change', async (e) => { if (e.target.id === 'as') { api.become(e.target.value); me = await api.profile(); shown = null; history.replaceState(null, '', '#' + NAV[me.role][0]); await refresh(); } });
app.addEventListener('submit', (e) => { if (e.target.id === 'register') { e.preventDefault(); const b = $('.btn.main', e.target); b.disabled = true; actions.saveRegister(e.target).finally(() => { b.disabled = false; }); } });
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-tab]'); if (t) { state[t.dataset.tab] = t.dataset.v; draw(); return; }
  if (e.target.id === 'out') { await api.signOut(); location.hash = ''; location.reload(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'goToday') { state = {}; draw(); return; }
  actions[b.dataset.act]({ ...b.dataset });
});
addEventListener('hashchange', () => { if (S) draw(); });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { const c = $('#cash'); if (c) drawCash(c); }, 150); });
// Pick up other people's changes when someone comes back to the tab, but never while a form or register is open.
document.addEventListener('visibilitychange', () => { if (!document.hidden && S && !api.demo && !$('dialog[open]') && !$('#register')) refresh().catch(() => {}); });

function signIn(needPassword) {
  app.innerHTML = html`<div class="login"><form><h1>${config.centreName}</h1>${needPassword ? html`<p>Choose a password to finish setting up your login.</p>` : html`<div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="username" required></div>`}
    <div class="field"><label for="password">${needPassword ? 'New password' : 'Password'}</label><input id="password" type="password" autocomplete="${needPassword ? 'new-password' : 'current-password'}" required minlength="${needPassword ? 10 : 1}">${needPassword && html`<small>At least 10 characters</small>`}</div>
    <p class="error" role="alert"></p><button class="btn main">${needPassword ? 'Save password' : 'Sign in'}</button>${!needPassword && html`<button type="button" class="btn link" id="forgot">Forgotten your password?</button>`}</form></div>`;
  const f = $('form', app), err = $('.error', app);
  f.onsubmit = async (e) => { e.preventDefault(); err.textContent = ''; const b = $('.btn.main', f); b.disabled = true;
    try { if (needPassword) await api.setPassword(f.password.value); else await api.signIn(f.email.value, f.password.value); history.replaceState(null, '', location.pathname); await enter(); } catch (x) { err.textContent = x.message; b.disabled = false; } };
  if (!needPassword) $('#forgot').onclick = async () => { if (!f.email.value) { err.textContent = 'Type your email first.'; return; } try { await api.forgot(f.email.value); toast('If that email has a login, a reset link is on its way.'); } catch (x) { err.textContent = x.message; } };
}
async function enter() {
  me = await api.profile();
  if (!me) return signIn(false);
  if (!me.role || !me.active) { app.innerHTML = html`<div class="login"><form><h1>No access yet</h1><p>${me.email} does not have access. Ask the centre manager to turn it on.</p><button type="button" class="btn" id="out">Sign out</button></form></div>`; return; }
  await refresh();
}
try {
  api = config.supabaseUrl ? await connect() : connectDemo();
  if (api.demo) api.become('manager');
  actions = makeActions(api, () => S, refresh);
  if (api.needsPassword) signIn(true); else await enter();
} catch (e) {
  console.error(e);
  app.innerHTML = html`<div class="login"><form><h1>The site could not open</h1><p>${e.message}</p><p>Check your internet connection, then reload the page.</p></form></div>`;
}
