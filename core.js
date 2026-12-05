// حالة التطبيق، الوصول للبيانات، التنقل بين الصفحات، ومكوّنات مشتركة.
import { sb } from './auth.js';
import {
  $, html, raw, icon, money, qty, fmtDateTime, toast, errMsg, withBusy,
  confirmDialog, readFields, createCombo
} from './ui.js';

export const ctx = { role: null, user: null };
export const view = $('#view');

/* ---------- الوحدات ---------- */
// عمود price_per_kg = سعر الوحدة الأساسية، و quantity_kg = الكمية بالوحدة الأساسية (كجم/لتر/قطعة)
export const UNITS = {
  kg: { name: 'كجم', small: 'جرام', factor: 1000, per: 'الكيلو' },
  l: { name: 'لتر', small: 'مل', factor: 1000, per: 'اللتر' },
  pc: { name: 'قطعة', small: 'قطعة', factor: 1, per: 'القطعة' }
};
export const UNIT_OPTIONS = [
  { value: 'kg', label: 'كيلو (خامات بالوزن)' },
  { value: 'l', label: 'لتر (خامات سائلة)' },
  { value: 'pc', label: 'قطعة (عبوات، ليبل، كراتين)' }
];
export const unitOf = u => UNITS[u] || UNITS.kg;
export const isLow = (balance, low) => +low > 0 && +balance <= +low;

/* ---------- أنواع الحركات ---------- */
export const TYPES = {
  purchase: { label: 'شراء', cls: 'ok' },
  issue: { label: 'صرف خامة', cls: 'low' },
  production: { label: 'إنتاج', cls: 'ok' },
  sale: { label: 'بيع', cls: 'amber' },
  adjust_material: { label: 'تسوية خامة', cls: 'gray' },
  adjust_product: { label: 'تسوية منتج', cls: 'gray' }
};
export const VISIBLE_TYPES = {
  factory: ['purchase', 'issue', 'production', 'adjust_material', 'sale', 'adjust_product'],
  store: ['sale', 'production', 'adjust_product']
};
const VOIDABLE = {
  factory: ['purchase', 'issue', 'adjust_material', 'production'],
  store: ['sale', 'adjust_product']
};

/* ---------- البيانات ---------- */
export async function run(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

const MOVE_COLS = 'id,type,quantity,unit_price,note,created_at,voided_at,ref_movement_id,material_id,product_id,agro_materials(name,unit),agro_products(name)';

export const api = {
  materials: () => run(sb.from('agro_material_stock').select('*').order('name')),
  productCosts: () => run(sb.from('agro_product_cost').select('*').order('name')),
  productStock: () => run(sb.from('agro_product_stock').select('*').order('name')),
  recipe: productId => run(sb.from('agro_recipe')
    .select('id,quantity_kg,material_id,agro_materials(name,unit,price_per_kg)')
    .eq('product_id', productId).order('id')),
  movements({ types, from, to, includeVoided = false, materialId, productId, offset = 0, limit = 50, withCost = false } = {}) {
    let q = sb.from('agro_movements').select(MOVE_COLS + (withCost ? ',agro_movement_costs(unit_cost)' : ''));
    if (types && types.length) q = q.in('type', types);
    if (from) q = q.gte('created_at', from.toISOString());
    if (to) q = q.lt('created_at', to.toISOString());
    if (!includeVoided) q = q.is('voided_at', null);
    if (materialId) q = q.eq('material_id', materialId);
    if (productId) q = q.eq('product_id', productId);
    return run(q.order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(offset, offset + limit - 1));
  },
  /** كل الحركات المطابقة (على صفحات من 1000) — للتقارير والتصدير */
  async allMovements(filter = {}) {
    const out = [];
    for (let offset = 0; offset < 50000; offset += 1000) {
      const page = await api.movements({ ...filter, offset, limit: 1000 });
      out.push(...page);
      if (page.length < 1000) break;
    }
    return out;
  },
  rpc: (fn, args) => run(sb.rpc(fn, args))
};

/** لقطة تكلفة الوحدة وقت الحركة (تظهر للمصنع فقط) */
export const costOf = m => {
  const c = m.agro_movement_costs;
  const v = Array.isArray(c) ? c[0]?.unit_cost : c?.unit_cost;
  return v == null ? null : +v;
};

export const moveItem = m => m.material_id
  ? { name: m.agro_materials?.name || '—', unit: unitOf(m.agro_materials?.unit).name }
  : { name: m.agro_products?.name || '—', unit: 'عبوة' };

/* ---------- التنقل ---------- */
const pages = {};
let currentKey = null;
let currentOpts = {};
let navToken = 0;
let onNavigate = () => {};
let liveCombos = [];

export function registerPages(map, onNav) {
  Object.assign(pages, map);
  if (onNav) onNavigate = onNav;
}
export const hasPage = key => !!pages[key];
export const currentPage = () => currentKey;

function clearView() {
  liveCombos.forEach(c => c.destroy());
  liveCombos = [];
  view.onclick = view.onsubmit = view.oninput = view.onchange = null;
}

/** history: 'push' (افتراضي) يجعل زر الرجوع في الموبايل يرجع للصفحة السابقة، 'replace' عند أول تحميل، 'none' عند الرجوع */
export async function go(key, opts = {}, { silent = false, history: hist = 'push' } = {}) {
  if (!pages[key]) {                       // صفحة غير موجودة أو غير مسموحة لهذا الحساب
    key = Object.keys(pages)[0];
    if (hist === 'none') hist = 'replace';
  }
  const token = ++navToken;
  currentKey = key;
  currentOpts = opts;
  onNavigate(key);
  if (!silent) {
    clearView();
    view.innerHTML = html`<div class="state"><div class="spinner"></div><p>جاري التحميل…</p></div>`;
    window.scrollTo(0, 0);
    try {
      const url = '#' + key;
      if (hist === 'replace' || (hist === 'push' && location.hash === url)) history.replaceState(null, '', url);
      else if (hist === 'push') history.pushState(null, '', url);
    } catch { /* غير مهم */ }
  }
  const alive = () => token === navToken;
  try {
    await pages[key]({ alive, opts });
  } catch (e) {
    if (!alive()) return;
    console.error(e);
    if (silent) { toast(errMsg(e, 'تعذّر تحديث البيانات.'), true); return; }
    clearView();
    view.innerHTML = html`<div class="state error">${icon('alert')}
      <h2>تعذّر تحميل الصفحة</h2>
      <p>${errMsg(e, 'حدث خطأ أثناء جلب البيانات.')}</p>
      <button type="button" class="btn btn-green" id="retryBtn">إعادة المحاولة</button></div>`;
    $('#retryBtn').addEventListener('click', () => go(key, opts));
  }
}
/** إعادة تحميل بيانات الصفحة الحالية بدون وميض التحميل */
export const reload = () => go(currentKey, currentOpts, { silent: true });

/**
 * يعرض محتوى الصفحة ويربط الأحداث بالتفويض:
 *  click(act, id, button)  للأزرار ذات data-act (id من أقرب عنصر data-id)
 *  submit(formName, form, submitButton) للنماذج ذات data-form
 */
export function mount(page, content, { click, submit, input, change } = {}) {
  if (!page.alive()) return false;
  clearView();
  view.innerHTML = content;
  if (click) {
    view.onclick = e => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled || !view.contains(b)) return;
      const row = b.closest('[data-id]');
      click(b.dataset.act, row ? row.dataset.id : null, b, e);
    };
  }
  if (submit) {
    view.onsubmit = e => {
      e.preventDefault();
      const f = e.target.closest('form');
      if (f) submit(f.dataset.form, f, e.submitter || f.querySelector('[type=submit]'));
    };
  }
  view.oninput = input || null;
  view.onchange = change || null;
  return true;
}

/** قائمة بحث داخل الصفحة (تُغلق تلقائيًا عند إعادة العرض) */
export function viewCombo(hostSelector, options) {
  const host = $(hostSelector, view);
  if (!host) return null;
  const c = createCombo(host, options);
  liveCombos.push(c);
  return c;
}

/** يقرأ النموذج ويتحقق منه ثم ينفّذ العملية مع تعطيل الزر وعرض الرسائل */
export async function submitForm(form, btn, fields, action, okMsg) {
  let values;
  try { values = readFields(form, fields); }
  catch (e) { toast(e.message, true); e.el?.focus(); return; }
  await withBusy(btn, async () => {
    try {
      const result = await action(values);
      if (okMsg) toast(typeof okMsg === 'function' ? okMsg(result, values) : okMsg);
      await reload();
    } catch (e) {
      if (e.isValidation) { toast(e.message, true); return; }
      console.error(e);
      toast(errMsg(e), true);
    }
  });
}

/* ---------- جداول ---------- */
/**
 * cols: [{ label, cls, cell(row) }]. على الموبايل يتحول كل صف إلى بطاقة (CSS + data-label).
 * rowAttrs(row) يجب أن ترجّع قالب html`` (قيمه مهرَّبة).
 */
export function table(cols, rows, { empty = 'لا توجد بيانات.', rowAttrs, foot, cls = '' } = {}) {
  cols = cols.filter(Boolean);
  if (!rows.length) return html`<div class="empty">${empty}</div>`;
  return html`<div class="table-wrap"><table class="rtable ${cls}">
    <thead><tr>${cols.map(c => html`<th class="${c.cls || ''}">${c.label}</th>`)}</tr></thead>
    <tbody>${rows.map(r => html`<tr ${rowAttrs ? rowAttrs(r) : ''}>${cols.map(c =>
      html`<td class="${c.cls || ''}" data-label="${c.label}">${c.cell(r)}</td>`)}</tr>`)}</tbody>
    ${foot ? html`<tfoot><tr>${foot.map(f =>
      html`<td class="${f.cls || ''}" ${f.span ? raw(`colspan="${+f.span}"`) : ''}>${f.value}</td>`)}</tr></tfoot>` : ''}
  </table></div>`;
}

const canVoid = m => !m.voided_at && !m.ref_movement_id && (VOIDABLE[ctx.role] || []).includes(m.type);

export function movesTable(rows, { actions = true, prices = true, empty = 'لا توجد حركات.' } = {}) {
  const signed = m => (m.type.startsWith('adjust') && +m.quantity > 0 ? '+' : '') + qty(m.quantity);
  return table([
    { label: 'التاريخ', cls: 'num muted nowrap', cell: m => html`<span dir="ltr">${fmtDateTime(m.created_at)}</span>` },
    {
      label: 'النوع', cls: 'nowrap', cell: m => html`<span class="pill ${TYPES[m.type]?.cls || 'gray'}">${TYPES[m.type]?.label || m.type}</span>${
        m.voided_at ? html` <span class="pill void">ملغاة</span>` : ''}`
    },
    { label: 'الصنف', cls: 'strong', cell: m => moveItem(m).name },
    { label: 'الكمية', cls: 'num nowrap', cell: m => html`<span dir="ltr">${signed(m)}</span> ${moveItem(m).unit}` },
    prices && { label: 'السعر', cls: 'num nowrap', cell: m => m.unit_price != null ? money(m.unit_price) : '—' },
    prices && { label: 'القيمة', cls: 'num nowrap', cell: m => m.unit_price != null ? money(m.unit_price * m.quantity) : '—' },
    { label: 'ملاحظة', cls: 'muted note', cell: m => m.note || '' },
    actions && {
      label: 'إجراء', cls: 'no-print actions', cell: m => canVoid(m)
        ? html`<button type="button" class="btn-sm btn-danger" data-act="void">${icon('undo')}<span>إلغاء</span></button>`
        : (m.ref_movement_id && !m.voided_at ? html`<span class="muted small">تابع لإنتاج</span>` : '')
    }
  ], rows, { empty, rowAttrs: m => html`data-id="${m.id}" class="${m.voided_at ? 'voided' : ''}"` });
}

/** إلغاء حركة بعد التأكيد. يرجّع true لو تم. */
export async function voidMove(id, rows) {
  const m = rows.find(x => String(x.id) === String(id));
  if (!m) return false;
  const it = moveItem(m);
  const extra = m.type === 'production' ? '\nلو خُصمت خامات تلقائيًا مع هذا الإنتاج فسترجع للمخزن.'
    : m.type === 'purchase' ? '\nلو كان هذا آخر شراء للخامة فسيرجع سعرها للسعر السابق.' : '';
  const ok = await confirmDialog({
    title: 'إلغاء حركة',
    message: `${TYPES[m.type]?.label || ''}: ${it.name} — ${qty(Math.abs(m.quantity))} ${it.unit}\n\nستبقى الحركة في السجل كحركة ملغاة، وتُعاد حسابات الأرصدة.${extra}`,
    confirmText: 'إلغاء الحركة', cancelText: 'رجوع', danger: true
  });
  if (!ok) return false;
  try {
    await api.rpc('agro_void_movement', { p_id: +id });
    toast('تم إلغاء الحركة وتحديث الأرصدة.');
    return true;
  } catch (e) {
    console.error(e);
    toast(errMsg(e, 'تعذّر إلغاء الحركة.'), true);
    return false;
  }
}

/** لوحة «آخر العمليات» تحت نماذج الإدخال — تعطي تأكيدًا بصريًا وإمكانية التراجع */
export function recentPanel(title, rows, opts) {
  return html`<section class="panel">
    <div class="panel-head"><h2>${title}</h2><button type="button" class="link-btn" data-act="all-moves">كل الحركات ${icon('back')}</button></div>
    <div class="panel-body flush">${movesTable(rows, { empty: 'لا توجد عمليات مسجلة بعد.', ...opts })}</div>
  </section>`;
}
