// Drives the real website against a real Postgres database, signed in as each role in turn.
// Only Supabase's network layer is replaced. Needs: tests/db.sh's Postgres settings, and Playwright.
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const root = path.join(import.meta.dirname, '..'), DB = process.env.TEST_DB || 'tuition_site_test';
const psql = (db, sql) => { const r = spawnSync('psql', ['-qAt', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-d', db], { input: sql, encoding: 'utf8' }); if (r.status) { const m = r.stderr.match(/ERROR:\s+(\w{5}): (.*)/); throw Object.assign(new Error(m?.[2] || r.stderr), { code: m?.[1] }); } return r.stdout.trim(); };
psql('postgres', `drop database if exists ${DB};`); psql('postgres', `create database ${DB};`);
const migrations = (await readdir(path.join(root, 'supabase/migrations'))).sort().map((f) => 'supabase/migrations/' + f);
for (const f of ['tests/supabase_stub.sql', ...migrations]) psql(DB, await readFile(path.join(root, f), 'utf8'));
const uid = (n) => `00000000-0000-0000-0000-00000000000${n}`, ROLES = ['manager', 'admin', 'receptionist', 'accounts', 'lecturer', 'student'];
ROLES.forEach((r, i) => psql(DB, `insert into auth.users values ('${uid(i + 1)}','${r}@example.com'); insert into profiles(id,role,full_name,email) values ('${uid(i + 1)}','${r}','Test ${r}','${r}@example.com');`));

const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`), name = (s) => { if (!/^[a-z_]+$/.test(s)) throw new Error('bad name ' + s); return s; };
function run(q, user) {
  const where = (q.filters || []).map(([c, op, v]) => `${name(c)} ${op} ${lit(v)}`).join(' and '), w = where ? ' where ' + where : '';
  let sql; const T = q.table && 'public.' + name(q.table);
  if (q.op === 'select') sql = `select coalesce(json_agg(x),'[]') from (select * from ${T}${w} ${q.order?.length ? 'order by ' + q.order.map(name) : ''} ${q.range ? `offset ${q.range[0]} limit ${q.range[1] - q.range[0] + 1}` : ''}) x`;
  if (q.op === 'insert' || q.op === 'upsert') { const rows = [q.rows].flat(), cols = [...new Set(rows.flatMap(Object.keys))].map(name); const pk = q.op === 'upsert' ? ` on conflict (${cols[0]}) do update set ${cols.map((c) => `${c}=excluded.${c}`)}` : ''; sql = `with r as (insert into ${T}(${cols}) select ${cols} from json_populate_recordset(null::${T}, ${lit(JSON.stringify(rows))}) ${pk} returning *) select coalesce(json_agg(r),'[]') from r`; }
  if (q.op === 'update') { const c = Object.keys(q.patch).map(name); sql = `with r as (update ${T} set ${c.map((k) => `${k}=(select ${k} from json_populate_record(null::${T}, ${lit(JSON.stringify(q.patch))}))`)}${w} returning *) select coalesce(json_agg(r),'[]') from r`; }
  if (q.op === 'delete') sql = `with r as (delete from ${T}${w} returning *) select coalesce(json_agg(r),'[]') from r`;
  if (q.op === 'rpc') { const a = Object.entries(q.args || {}).map(([k, v]) => `${name(k)} => ${typeof v === 'object' ? lit(JSON.stringify(v)) : lit(v)}`), set = q.fn.startsWith('my_'); sql = set ? `select coalesce(json_agg(x),'[]') from public.${name(q.fn)}() x` : `select coalesce(to_json(x)::text,'null') from (select public.${name(q.fn)}(${a}) x) y`; }
  try { const out = psql(DB, `begin; set local role authenticated; set local "request.jwt.sub" = '${user}'; ${sql}; commit;`); return { data: out ? JSON.parse(out) : null, error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
}
const FAKE = `export function createClient(){const S=sessionStorage;const q=(o)=>{const b={select(){o.op??='select';return b},insert(rows){o.op='insert';o.rows=rows;return b},upsert(rows){o.op='upsert';o.rows=rows;return b},update(p){o.op='update';o.patch=p;return b},delete(){o.op='delete';return b},eq(c,v){(o.filters??=[]).push([c,'=',v]);return b},gte(c,v){(o.filters??=[]).push([c,'>=',v]);return b},order(c){(o.order??=[]).push(c);return b},range(a,z){o.range=[a,z];return b},maybeSingle(){o.one=1;return b},then(y,n){return window.__db(o,S.uid).then(r=>o.one&&r.data?{data:r.data[0]||null,error:null}:r).then(y,n)}};return b};
return{from:t=>q({table:t}),rpc:(fn,args)=>q({op:'rpc',fn,args}),auth:{async getSession(){return{data:{session:S.uid?{user:{id:S.uid,email:'x'}}:null}}},async signInWithPassword({email}){const u=await window.__user(email);if(!u)return{data:null,error:{message:'Invalid login credentials'}};S.uid=u;return{data:{},error:null}},async signOut(){delete S.uid}},functions:{async invoke(n,{body}){return{data:await window.__fn(n,body),error:null}}}}}`;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (q, r) => { const f = q.url.split('?')[0].replace(/\/$/, '/index.html'); try { let b = await readFile(path.join(root, 'web', f), 'utf8'); if (f.endsWith('config.js')) b = b.replace(/supabaseUrl: '[^']*'/, "supabaseUrl: 'https://test.invalid'"); r.writeHead(200, { 'content-type': types[path.extname(f)] }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const url = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), errors = [];
const ctx = await browser.newContext({ timezoneId: 'Europe/London' }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
page.on('pageerror', (e) => errors.push(e.message));
await ctx.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }));
await ctx.route(/fonts\./, (r) => r.abort());
await ctx.exposeFunction('__db', run); await ctx.exposeFunction('__user', (e) => psql(DB, `select id from auth.users where email=${lit(e)}`));
await ctx.exposeFunction('__fn', (n, b) => { if (n !== 'send-messages') return { ok: true }; psql(DB, `update messages set status='failed', error='WhatsApp sending is not set up yet' where id in (${b.ids.map(lit)})`); return { sent: 0, failed: b.ids.length }; });

let passed = 0; const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); passed++; console.log('ok  ' + m); };
const as = async (role) => { await page.goto(url); await page.reload(); await page.waitForSelector('#out, #email'); if (await page.$('#out')) await page.click('#out'); await page.waitForSelector('#email'); await page.fill('#email', role + '@example.com'); await page.fill('#password', 'x'); await page.click('.login .main'); await page.waitForSelector('main'); };
const go = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(80); };
const act = (a, n = 0) => page.locator(`main [data-act="${a}"]`).nth(n).click();
const save = async (v, want) => { for (const [k, x] of Object.entries(v)) { const el = page.locator(`dialog [name="${k}"]`); if (x === true) await el.check(); else if (Array.isArray(x)) for (const d of x) await page.locator(`dialog [name="${k}"][value="${d}"]`).check({ force: true }); else if (await el.evaluate((e) => e.tagName) === 'SELECT') { const o = await el.locator('option').evaluateAll((os, t) => os.find((z) => z.value === t || z.textContent.includes(t))?.value, x); await el.selectOption(o); } else await el.fill(String(x)); }
  await page.click('dialog footer button'); await page.waitForFunction((w) => document.querySelector('#toast').textContent.includes(w) || document.querySelector('dialog[open] .error')?.textContent, want); const t = await page.textContent('#toast'), e = await page.locator('dialog[open] .error').textContent({ timeout: 100 }).catch(() => ''); ok(t.includes(want) && !e, `${want} ${e}`); await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); };
const text = () => page.innerText('main'), day = (n) => psql(DB, `select private.today() + ${n}`);

try {
  await as('admin');
  await go('team'); ok(!(await page.$('main [data-act="inviteStaff"]')), 'admin sees lecturers but no staff logins on Team'); await act('addLecturer'); await save({ full_name: 'Lena Lecturer', email: 'lecturer@example.com', phone: '07700 900111', whatsapp_ok: true }, 'Lecturer added');
  await go('classes'); await act('addCourse'); await save({ title: 'Maths', code: 'MA', fee: 300 }, 'Course added');
  await act('addClass'); await save({ course_id: 'Maths', name: 'Maths daily', lecturer_id: 'Lena', room: 'R1', weekdays: [1, 2, 3, 4, 5, 6, 7], start_time: '09:00', end_time: '11:00', start_date: day(-3), end_date: day(20) }, 'Class added');
  psql(DB, `update lecturers set profile_id='${uid(5)}'`);
  await as('receptionist');
  await act('addStudent'); await save({ full_name: 'Stan Student', date_of_birth: '1990-01-01', phone: '07700 900222', email: 'student@example.com', whatsapp_ok: true }, 'registered as S1001');
  ok(psql(DB, 'select phone from students') === '+447700900222', 'phone number saved in WhatsApp form');
  await act('enrol'); await save({ p_class: 'Maths daily', p_instalments: '3', p_first_due: day(-2) }, 'Enrolled');
  psql(DB, `update students set profile_id='${uid(6)}'`);
  await go('followups'); await act('takePayment'); await save({ amount: 40, method: 'cash' }, 'Payment recorded');
  ok((await text()).includes('£60.00'), 'follow-up list shows the new balance');
  await act('logContact'); await save({ outcome: 'Will pay <b>Friday</b>', promised_on: day(3) }, 'Contact saved');
  ok((await text()).includes('<b>Friday</b>'), 'typed HTML is shown as plain text');
  await act('remind'); await save({}, '1 not sent');
  await go('messages'); await page.click('[data-v=failed]'); ok((await text()).includes('Hello Stan, a reminder that £60.00 for INV-1001'), 'reminder filled in'); ok((await page.getAttribute('main a[href*="wa.me"]', 'href')).startsWith('https://wa.me/447700900222?text=Hello%20Stan'), 'WhatsApp link works without setup');
  await act('sentByHand'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Marked as sent')); passed++;
  await as('lecturer');
  await act('openRegister'); await page.waitForSelector('#register'); await act('allPresent'); await page.click('#register .main'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Register saved')); passed++;
  await go('mypay'); await act('logHours'); await save({ hours: 1.5, kind: 'marking' }, 'Hours added'); ok((await text()).includes('3.5'), 'register added 2 hours to the 1.5 typed in');
  await go('messages'); await act('writeIn'); await save({ body: 'Printer is broken' }, 'Message sent to the centre');
  await as('accounts');
  await go('pay'); await act('setRate'); await save({ rate: 30 }, 'Rate saved'); await act('approveAll'); await save({}, 'All hours approved');
  await act('makePayment'); await save({}, 'Payment created'); ok((await text()).includes('£105.00'), '3.5 hours at £30 is £105'); await act('markPayPaid'); await save({ reference: 'BACS1' }, 'Marked as paid');
  await go('costs'); await act('addCost'); await save({ category: 'rent', description: 'Centre rent', amount: 1200, due_on: day(0).slice(0, 8) + '01', recurring: true }, 'Cost added'); await act('costPaid'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('paid today')); passed++;
  await page.selectOption('#s-month', { index: 0 }); await act('copyCosts'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Repeating costs added')); ok((await text()).includes('Centre rent'), 'rent copied to next month');
  await go('fees'); await act('addInvoice'); await save({ student_id: 'Stan', description: 'Exam entry', amount: 55 }, 'Charge added');
  await act('openInvoice'); await page.click('dialog [data-act=refund]'); await save({ amount: 10, reference: 'Overcharged' }, 'Refund recorded');
  await go('reports'); ok((await text()).includes('£30.00'), 'report counts money in after the refund'); ok(await page.$('#cash path'), 'chart is drawn');
  await as('student');
  ok((await text()).includes('Maths daily') && (await text()).includes('Lena Lecturer'), 'student sees their class and lecturer');
  await go('myfees'); ok((await text()).includes('£325.00'), 'student sees what is left to pay'); await go('myattendance'); ok((await text()).includes('100%'), 'student sees attendance');
  await go('messages'); ok((await text()).includes('a reminder that'), 'student sees the reminder'); await act('writeIn'); await save({ body: 'I will be late' }, 'Message sent');
  await as('manager');
  await go('messages'); ok((await text()).includes('I will be late'), 'manager sees the student message'); await act('handled'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('dealt with')); passed++;
  await go('lecturers'); ok((await text()).includes('Lena Lecturer') && (await page.innerText('nav')).includes('Staff'), 'manager finds lecturers under Team');
  await go('team'); await act('inviteStaff'); await save({ full_name: 'Nia New', role: 'Lecturer', email: 'nia@example.com' }, 'Lecturer added and invitation sent'); await page.waitForTimeout(100); ok((await text()).includes('Nia New'), 'invited lecturer appears under Lecturers');
  ok(!(await page.$$eval('nav a:not(.sub)', (a) => a.map((x) => x.textContent))).includes('Lecturers'), 'Lecturers is not in the main menu');
  await go('team'); ok((await text()).includes('payments added'), 'audit log shows payments'); await act('editStaff', 1); await save({ role: 'accounts' }, 'Changes saved');
  await go('classes'); await act('openClass'); await act('cancelSession'); await save({}, 'Class cancelled');
  ok(errors.length === 0, 'no page errors ' + errors);
  console.log(`${passed} checks passed`);
} catch (e) { console.error(e.message, errors, await page.locator('dialog[open]').innerText({ timeout: 200 }).catch(() => '')); process.exitCode = 1; } finally { await browser.close(); server.close(); }
