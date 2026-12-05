// أدوات الواجهة المشتركة: قوالب آمنة، تنسيق أرقام، إشعارات، نوافذ، قائمة بحث.

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

/* ---------- قوالب HTML آمنة: كل قيمة تُهرَّب تلقائيًا إلا ما يُغلَّف بـ raw() ---------- */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = s => new Raw(String(s ?? ''));
const render = v =>
  v == null || v === false || v === true ? ''
    : v instanceof Raw ? v.s
      : Array.isArray(v) ? v.map(render).join('')
        : esc(v);
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += render(vals[i]) + strings[i + 1];
  return new Raw(out);
}

/* ---------- أيقونات ---------- */
const ICONS = {
  dash: '<path d="M3 13h8V3H3z"/><path d="M13 21h8V11h-8z"/><path d="M13 3h8v6h-8z"/><path d="M3 17h8v4H3z"/>',
  mat: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
  buy: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 13h11"/><path d="M6 6h15l-1.5 8H7"/>',
  issue: '<path d="M21 12H7"/><path d="M11 6l-6 6 6 6"/><path d="M21 4v16"/>',
  prod: '<path d="M3 21h18"/><path d="M5 21V8l5 3V8l5 3V8l4 3v10"/>',
  factory: '<path d="M3 21h18V10l-6 4V10l-6 4V5H3z"/>',
  sale: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  store: '<path d="M3 9l1-5h16l1 5"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>',
  move: '<path d="M7 7h14"/><path d="M7 7l4-4M7 7l4 4"/><path d="M17 17H3"/><path d="M17 17l-4-4M17 17l-4 4"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  del: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>',
  print: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  rep: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2"/><path d="M16 7l3 3"/><path d="M19 4l2 2"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  undo: '<path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/>',
  down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  scale: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 7a3.5 3.5 0 0 0 6 0z"/><path d="M19 7l-3 7a3.5 3.5 0 0 0 6 0z"/><path d="M8 21h8"/>',
  box: '<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>',
  alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.1 10.4A6 6 0 1 1 10.4 18"/><path d="M7 6h1v4"/>',
  back: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>'
};
export const icon = k => raw(
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k] || ''}</svg>`);

/* ---------- أرقام وتواريخ ---------- */
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfq = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
export const money = n => `${nf2.format(+n || 0)} ج`;   // مسافة غير قابلة للكسر: الرقم والعملة لا يفترقان
export const qty = n => nfq.format(+n || 0);
export const pct = n => `${(+n || 0).toFixed(1)}%`;
export const sum = (arr, fn) => arr.reduce((s, x) => s + (+fn(x) || 0), 0);
export const round = (n, d = 4) => { const p = 10 ** d; return Math.round((+n + Number.EPSILON) * p) / p; };

/** يقرأ رقمًا يكتبه المستخدم: يقبل الأرقام العربية (٠-٩) والفاصلة العشرية العربية. يرجّع NaN لو غير صحيح. */
export function parseNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim()
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/٫/g, '.')
    .replace(/[٬\s]/g, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');   // 1,250.5 = فواصل آلاف
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return parseFloat(s);
}

export const fmtDateTime = ts => {
  const d = new Date(ts);
  return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};
export const fmtDate = ts => new Date(ts).toLocaleDateString('en-GB');
/** تاريخ محلي بصيغة YYYY-MM-DD (لحقول type=date) */
export const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** بداية اليوم المحلي من نص YYYY-MM-DD */
export const dayStart = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** توحيد النص العربي للبحث (همزات، تاء مربوطة، تشكيل) */
export const normalize = s => String(s ?? '').toLowerCase()
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و')
  .replace(/\s+/g, ' ').trim();

/* ---------- رسائل الأخطاء ---------- */
export function errMsg(e, fallback = 'حدث خطأ غير متوقع. حاول مرة أخرى.') {
  if (!e) return fallback;
  const code = e.code || '';
  const msg = e.message || '';
  if (code === 'P0001' && msg) return msg;                 // رسالة مكتوبة للمستخدم من قاعدة البيانات
  if (code === '23505') return 'هذا الاسم مستخدم بالفعل.';
  if (code === '23503') return 'لا يمكن الحذف لوجود بيانات مرتبطة.';
  if (code === '23514') return 'قيمة غير مقبولة — راجع الأرقام المدخلة.';
  if (code === '22003') return 'الرقم المدخل أكبر من المسموح.';
  if (code === '42501' || e.status === 401 || e.status === 403) return 'ليس لديك صلاحية لهذا الإجراء.';
  if (/failed to fetch|networkerror|load failed|network request/i.test(msg)) {
    return 'تعذّر الاتصال بالخادم — تأكد من الإنترنت وحاول مرة أخرى.';
  }
  return fallback;
}

/* ---------- إشعار ---------- */
let toastTimer;
export function toast(msg, isErr = false) {
  let t = $('#toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    t.addEventListener('click', () => { t.className = 'toast'; });
    document.body.append(t);
  }
  t.textContent = msg;
  t.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, isErr ? 6500 : 2800);
}

/** يعطّل الزر أثناء تنفيذ عملية غير متزامنة (يمنع الضغط المزدوج) */
export async function withBusy(btn, fn, busyText = 'جاري التنفيذ…') {
  if (!btn) return fn();
  if (btn.disabled) return undefined;
  const old = btn.innerHTML;
  btn.disabled = true;
  if (busyText) btn.textContent = busyText;
  try { return await fn(); }
  finally { btn.disabled = false; btn.innerHTML = old; }
}

/* ---------- النوافذ ---------- */
const modalStack = [];
let uid = 0;
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function openModal({ title = '', content, size = '', onClose } = {}) {
  const prevFocus = document.activeElement;
  const wrap = document.createElement('div');
  const id = 'modal-title-' + (++uid);
  wrap.className = 'modal show';
  wrap.innerHTML = html`
    <div class="modal-content ${size}" role="dialog" aria-modal="true" aria-labelledby="${id}">
      <div class="modal-header">
        <h3 id="${id}">${title}</h3>
        <button type="button" class="close-btn" aria-label="إغلاق">&times;</button>
      </div>
      <div class="modal-body"></div>
    </div>`;
  const body = $('.modal-body', wrap);
  if (content instanceof Node) body.append(content);
  else if (content != null) body.innerHTML = content;

  let closed = false;
  let downOnBackdrop = false;
  const api = {
    el: wrap,
    body,
    setTitle(t) { $('#' + id, wrap).textContent = t; },
    close(result) {
      if (closed) return;
      closed = true;
      wrap.remove();
      modalStack.splice(modalStack.indexOf(api), 1);
      if (!modalStack.length) document.body.classList.remove('modal-open');
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus?.();
      onClose?.(result);
    }
  };
  wrap.addEventListener('mousedown', e => { downOnBackdrop = e.target === wrap; });
  wrap.addEventListener('click', e => { if (e.target === wrap && downOnBackdrop) api.close(); });
  $('.close-btn', wrap).addEventListener('click', () => api.close());
  document.body.append(wrap);
  document.body.classList.add('modal-open');
  modalStack.push(api);
  queueMicrotask(() => {
    if (closed || wrap.contains(document.activeElement)) return;
    const first = body.querySelector('[data-autofocus]') || body.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea') || body.querySelector('button');
    (first || $('.close-btn', wrap)).focus();
  });
  return api;
}

document.addEventListener('keydown', e => {
  if (!modalStack.length) return;
  const top = modalStack[modalStack.length - 1];
  if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); top.close(); return; }
  if (e.key !== 'Tab') return;
  const f = $$(FOCUSABLE, top.el).filter(el => el.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (!top.el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

export const hasOpenModal = () => modalStack.length > 0;
export function closeModals() { [...modalStack].reverse().forEach(m => m.close()); }

export function confirmDialog({ title = 'تأكيد', message = '', confirmText = 'تأكيد', cancelText = 'رجوع', danger = false } = {}) {
  return new Promise(resolve => {
    const m = openModal({
      title, size: 'sm', onClose: r => resolve(r === true),
      content: html`
        <p class="dialog-msg">${message}</p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-ghost" data-x="no" ${danger ? raw('data-autofocus') : ''}>${cancelText}</button>
          <button type="button" class="btn ${danger ? 'btn-red' : 'btn-green'}" data-x="yes" ${danger ? '' : raw('data-autofocus')}>${confirmText}</button>
        </div>`
    });
    $('[data-x=yes]', m.body).addEventListener('click', () => m.close(true));
    $('[data-x=no]', m.body).addEventListener('click', () => m.close(false));
  });
}

export function fieldHtml(f) {
  const id = 'fd_' + f.name;
  if (f.type === 'static') {
    return html`<div class="field static"><span class="lbl">${f.label}</span><strong>${f.value}</strong></div>`;
  }
  if (f.type === 'select') {
    return html`<div class="field"><label for="${id}">${f.label}</label>
      <select id="${id}" name="${f.name}">${f.options.map(o =>
        html`<option value="${o.value}" ${String(o.value) === String(f.value) ? raw('selected') : ''}>${o.label}</option>`)}</select>
      ${f.hint ? html`<small class="hint">${f.hint}</small>` : ''}</div>`;
  }
  const isNum = f.type === 'number';
  const type = isNum ? 'text' : (f.type || 'text');
  return html`<div class="field"><label for="${id}">${f.label}</label>
    <input id="${id}" name="${f.name}" type="${type}" value="${f.value ?? ''}" placeholder="${f.placeholder ?? ''}"
      autocomplete="${f.autocomplete || 'off'}" maxlength="${f.maxlength || (isNum ? 18 : 200)}"
      ${isNum ? raw('inputmode="decimal" class="num-input"') : ''}>
    ${f.hint ? html`<small class="hint">${f.hint}</small>` : ''}</div>`;
}

function fieldError(message, el) { const e = new Error(message); e.el = el; e.isValidation = true; return e; }

/** يقرأ ويتحقق من حقول نموذج حسب تعريفها. يرمي خطأ تحقق برسالة عربية. */
export function readFields(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'static') continue;
    const el = form.elements.namedItem(f.name);
    if (!el) continue;
    let v = el.value;
    if (f.type === 'number') {
      if (v.trim() === '') {
        if (f.required) throw fieldError(`اكتب ${f.label}.`, el);
        out[f.name] = f.emptyValue ?? null;
        continue;
      }
      const n = parseNum(v);
      if (Number.isNaN(n)) throw fieldError(`«${f.label}» يجب أن يكون رقمًا صحيحًا.`, el);
      if (f.min != null && n < f.min) throw fieldError(`«${f.label}» لا يمكن أن يكون أقل من ${f.min}.`, el);
      if (f.gt != null && n <= f.gt) throw fieldError(`«${f.label}» يجب أن يكون أكبر من ${f.gt}.`, el);
      if (f.max != null && n > f.max) throw fieldError(f.maxMsg || `«${f.label}» أكبر من المسموح (${qty(f.max)}).`, el);
      out[f.name] = n;
    } else {
      if (f.type !== 'password') v = v.trim();
      if (f.required && !v) throw fieldError(`اكتب ${f.label}.`, el);
      out[f.name] = v;
    }
  }
  return out;
}

/** نافذة نموذج عامة. onSubmit(values) قد ترمي خطأ فيظهر داخل النافذة. ترجّع نتيجة onSubmit أو undefined لو أُلغيت. */
export function formDialog({ title, intro, fields, submitText = 'حفظ', onSubmit, size = 'sm' }) {
  return new Promise(resolve => {
    let done = false;
    const m = openModal({
      title, size, onClose: r => resolve(done ? r : undefined),
      content: html`
        <form novalidate>
          ${intro ? html`<p class="dialog-msg">${intro}</p>` : ''}
          <div class="form-err" role="alert" hidden></div>
          ${fields.map(fieldHtml)}
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost" data-x="cancel">إلغاء</button>
            <button type="submit" class="btn btn-green">${submitText}</button>
          </div>
        </form>`
    });
    const form = $('form', m.body);
    const errBox = $('.form-err', form);
    const btn = $('[type=submit]', form);
    $('[data-x=cancel]', form).addEventListener('click', () => m.close());
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (btn.disabled) return;
      errBox.hidden = true;
      let values;
      try { values = readFields(form, fields); }
      catch (ve) { errBox.textContent = ve.message; errBox.hidden = false; ve.el?.focus(); return; }
      const label = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'جاري الحفظ…';
      try {
        const r = await onSubmit(values);
        done = true;
        m.close(r ?? values);
      } catch (err) {
        if (!err.isValidation) console.error(err);
        errBox.textContent = err.isValidation ? err.message : errMsg(err);
        errBox.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = label;
      }
    });
  });
}
export const validationError = message => fieldError(message, null);

/* ---------- قائمة منسدلة قابلة للبحث ----------
   تُبنى بعناصر DOM و textContent فقط (لا innerHTML)، والقائمة تُعرض فوق الصفحة
   بـ position:fixed حتى لا تُقصّ داخل اللوحات أو النوافذ. */
let comboSeq = 0;
export function createCombo(host, { options = [], value = null, placeholder = 'ابحث أو اختر…', onChange, id, emptyText = 'لا توجد نتائج مطابقة' } = {}) {
  const listId = 'combo-list-' + (++comboSeq);
  host.classList.add('combo');
  host.textContent = '';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'combo-input';
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (id) input.id = id;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', listId);
  const arrow = document.createElement('span');
  arrow.className = 'combo-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  host.append(input, arrow);

  const list = document.createElement('ul');
  list.className = 'combo-list';
  list.id = listId;
  list.setAttribute('role', 'listbox');

  let opts = options.slice();
  let selected = null;
  let filtered = [];
  let active = -1;
  let open = false;

  const same = (a, b) => String(a) === String(b);

  function place() {
    const r = input.getBoundingClientRect();
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const below = vh - r.bottom;
    const above = r.top;
    const vw = document.documentElement.clientWidth;
    const w = Math.min(Math.max(r.width, 230), vw - 16);
    const rtl = getComputedStyle(input).direction === 'rtl';
    list.style.left = Math.max(8, Math.min(rtl ? r.right - w : r.left, vw - w - 8)) + 'px';
    list.style.width = w + 'px';
    if (below >= 200 || below >= above) {
      list.style.top = (r.bottom + 4) + 'px';
      list.style.bottom = 'auto';
      list.style.maxHeight = Math.max(110, Math.min(300, below - 12)) + 'px';
    } else {
      list.style.top = 'auto';
      list.style.bottom = (window.innerHeight - r.top + 4) + 'px';
      list.style.maxHeight = Math.max(110, Math.min(300, above - 12)) + 'px';
    }
  }

  function renderList() {
    list.textContent = '';
    if (!filtered.length) {
      const li = document.createElement('li');
      li.className = 'combo-empty';
      li.textContent = opts.length ? emptyText : 'القائمة فارغة';
      list.append(li);
      input.removeAttribute('aria-activedescendant');
      return;
    }
    filtered.forEach((o, i) => {
      const li = document.createElement('li');
      li.className = 'combo-opt' + (i === active ? ' active' : '') + (selected && same(o.value, selected.value) ? ' selected' : '');
      li.id = `${listId}-${i}`;
      li.dataset.i = i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      const a = document.createElement('span');
      a.className = 'combo-opt-label';
      a.textContent = o.label;
      li.append(a);
      if (o.hint) {
        const b = document.createElement('span');
        b.className = 'combo-opt-hint';
        b.textContent = o.hint;
        li.append(b);
      }
      list.append(li);
    });
    if (active >= 0) {
      input.setAttribute('aria-activedescendant', `${listId}-${active}`);
      list.children[active]?.scrollIntoView({ block: 'nearest' });
    }
  }

  function filter(q) {
    const n = normalize(q);
    filtered = n ? opts.filter(o => normalize(o.label).includes(n)) : opts.slice();
    active = -1;
    if (!n && selected) active = filtered.findIndex(o => same(o.value, selected.value));
    if (active < 0 && filtered.length) active = 0;
  }

  const onScroll = e => { if (e.target !== list) place(); };

  function show(q = '') {
    filter(q);
    if (!open) {
      open = true;
      document.body.append(list);
      input.setAttribute('aria-expanded', 'true');
      window.addEventListener('scroll', onScroll, true);
      window.addEventListener('resize', place);
      window.visualViewport?.addEventListener('resize', place);
    }
    renderList();
    place();
  }

  function hide() {
    if (!open) return;
    open = false;
    list.remove();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('resize', place);
  }

  function choose(o, fire = true) {
    const changed = !same(selected?.value, o?.value);
    selected = o || null;
    input.value = selected ? selected.label : '';
    host.classList.toggle('has-value', !!selected);
    hide();
    if (fire && changed) onChange?.(selected ? selected.value : null, selected);
  }

  input.addEventListener('focus', () => { input.select(); show(''); });
  input.addEventListener('click', () => { if (!open) show(''); });
  input.addEventListener('input', () => show(input.value));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) show('');
      else if (filtered.length) { active = (active + 1) % filtered.length; renderList(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && filtered.length) { active = (active - 1 + filtered.length) % filtered.length; renderList(); }
    } else if (e.key === 'Enter') {
      if (open && filtered[active]) { e.preventDefault(); choose(filtered[active]); }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); input.value = selected ? selected.label : ''; hide(); }
    }
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement === input) return;
      if (input.value.trim() === '' && selected) choose(null);
      else input.value = selected ? selected.label : '';
      hide();
    }, 130);
  });
  list.addEventListener('mousedown', e => e.preventDefault());           // يبقى التركيز على الحقل
  list.addEventListener('click', e => {
    const li = e.target.closest('.combo-opt');
    if (li) choose(filtered[+li.dataset.i]);
  });

  const initial = value != null ? opts.find(o => same(o.value, value)) : (opts.length === 1 ? opts[0] : null);
  if (initial) choose(initial, false);

  return {
    input,
    get value() { return selected ? selected.value : null; },
    get option() { return selected; },
    setValue(v, fire = false) { choose(v == null ? null : opts.find(o => same(o.value, v)) || null, fire); },
    setOptions(next) {
      opts = next.slice();
      if (selected) {
        const keep = opts.find(o => same(o.value, selected.value));
        selected = keep || null;
        input.value = selected ? selected.label : '';
        host.classList.toggle('has-value', !!selected);
      }
      if (open) show(input.value === (selected?.label ?? '') ? '' : input.value);
    },
    focus() { input.focus(); },
    destroy() { hide(); }
  };
}

/* ---------- تصدير ملفات ---------- */
export function downloadFile(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** CSV يفتح في Excel بالعربي (BOM)، مع حماية من حقن المعادلات في الخلايا النصية */
export function toCSV(headers, rows) {
  const cell = v => {
    if (v == null) return '';
    if (typeof v === 'number') return String(v);
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [headers, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
}
