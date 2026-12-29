// Small building blocks: safe HTML, tables, pop-up forms and notices.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const out = (v) => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v);
/** Template that escapes every value, so names or messages can never run as code. */
export const html = (s, ...v) => new Raw(s.reduce((a, x, i) => a + x + (i < v.length ? out(v[i]) : ''), ''));

export const $ = (q, el = document) => el.querySelector(q);
const TONE = { overdue: 'bad', absent: 'bad', failed: 'bad', rejected: 'bad', withdrawn: 'off', cancelled: 'off', left: 'off', closed: 'off', disabled: 'off', paused: 'warn', late: 'warn', 'part paid': 'warn', submitted: 'warn', 'to pay': 'warn', unpaid: 'warn', queued: 'warn', sending: 'warn', received: 'warn', excused: 'off', paid: 'good', present: 'good', approved: 'good', active: 'good', held: 'good', sent: 'good', delivered: 'good', read: 'good', open: 'good' };
export const tag = (s, label = s) => html`<span class="tag ${TONE[s] || 'off'}">${label}</span>`;
export const btn = (act, label, data = {}, cls = '') => html`<button type="button" class="btn ${cls}" data-act="${act}" ${new Raw(Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' '))}>${label}</button>`;
export const empty = (text, action) => html`<div class="empty"><p>${text}</p>${action}</div>`;

/** cols: [heading, cell(row), class]. Becomes stacked cards on a phone. */
export const table = (cols, rows, none = 'Nothing to show.') => !rows.length ? empty(none) : html`
  <div class="tablewrap"><table><thead><tr>${cols.map((c) => html`<th class="${c[2]}">${c[0]}</th>`)}</tr></thead>
  <tbody>${rows.map((r) => html`<tr>${cols.map((c) => html`<td class="${c[2]}" data-l="${c[0]}">${c[1](r)}</td>`)}</tr>`)}</tbody></table></div>`;

const control = (f) => {
  const a = html`id="f-${f.name}" name="${f.name}" ${f.required ? new Raw('required') : ''}`;
  if (f.type === 'select') return html`<select ${a}>${f.options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(f.value ?? '') ? new Raw('selected') : ''}>${l}</option>`)}</select>`;
  if (f.type === 'textarea') return html`<textarea ${a} rows="${f.rows || 3}">${f.value}</textarea>`;
  if (f.type === 'days') return html`<div class="days" id="f-${f.name}">${f.options.map((d, i) => html`<label><input type="checkbox" name="${f.name}" value="${i + 1}" ${f.value?.includes(i + 1) ? new Raw('checked') : ''}><span>${d}</span></label>`)}</div>`;
  return html`<input ${a} type="${f.type || 'text'}" value="${f.value}" ${new Raw(['min', 'max', 'step', 'autocomplete', 'list'].filter((k) => f[k] != null).map((k) => `${k}="${esc(f[k])}"`).join(' '))}>`;
};
const field = (f) => !f ? '' : f.type === 'note' ? html`<p class="note wide">${f.text}</p>`
  : f.type === 'checkbox' ? html`<label class="check ${f.wide ? 'wide' : ''}"><input type="checkbox" name="${f.name}" id="f-${f.name}" ${f.value ? new Raw('checked') : ''}><span>${f.label}</span></label>`
  : html`<div class="field ${f.wide ? 'wide' : ''}"><label for="f-${f.name}">${f.label}${f.required ? '' : html` <small>optional</small>`}</label>${control(f)}${f.hint && html`<small class="hint">${f.hint}</small>`}</div>`;

let dlg;
export const closeDialog = () => dlg?.close();
/** Opens a form. save(values) may throw: the message is shown and what was typed is kept. */
export function form({ title, fields, action, save, danger, onOpen }) {
  dlg?.remove();
  dlg = document.createElement('dialog');
  dlg.innerHTML = html`<form novalidate><header><h2>${title}</h2><button type="button" class="x" aria-label="Close">Close</button></header>
    <div class="fields">${fields.map(field)}</div><p class="error" role="alert"></p>
    <footer>${action && html`<button class="btn main ${danger ? 'danger' : ''}">${action}</button>`}</footer></form>`;
  document.body.append(dlg);
  const el = $('form', dlg), err = $('.error', dlg), b = $('footer button', dlg);
  $('.x', dlg).onclick = () => dlg.close();
  el.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = '';
    const bad = [...el.elements].find((x) => !x.checkValidity());
    if (bad) { err.textContent = `${$(`label[for="${bad.id}"]`, el)?.firstChild.textContent || 'A field'}: ${bad.validationMessage}`; bad.focus(); return; }
    const v = {}, fd = new FormData(el);
    for (const f of fields) {
      if (!f?.name) continue;
      const x = fd.get(f.name);
      v[f.name] = f.type === 'checkbox' ? fd.has(f.name) : f.type === 'days' ? fd.getAll(f.name).map(Number) : x === '' ? null : f.type === 'number' ? Number(x) : typeof x === 'string' ? x.trim() : x;
    }
    b.disabled = true;
    try { const msg = await save(v); dlg.close(); if (msg) toast(msg); } catch (ex) { err.textContent = ex.message; } finally { b.disabled = false; }
  };
  dlg.showModal(); onOpen?.(el);
}
export const confirmBox = (title, text, action, save) => form({ title, fields: [{ type: 'note', text }], action, danger: true, save });

export function toast(text, bad) {
  const t = $('#toast'); t.textContent = text; t.className = bad ? 'on bad' : 'on';
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; }, 5000);
}

export function csv(name, cols, rows, demo) {
  const q = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?[\d.]+$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = [cols.map((c) => c[0]), ...rows.map((r) => cols.map((c) => c[1](r)))].map((r) => r.map(q).join(',')).join('\r\n');
  if (demo) { navigator.clipboard?.writeText(text).then(() => toast('Copied. The live site downloads this as a file for Excel.'), () => toast('Copying is blocked in this preview.', true)); return; }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })), download: name + '.csv' });
  a.click(); URL.revokeObjectURL(a.href);
}
