// صفحات المصنع والمحل
import { sb } from './auth.js';
import {
  ctx, api, run, go, reload, mount, viewCombo, submitForm, table, movesTable, voidMove, recentPanel,
  unitOf, UNIT_OPTIONS, isLow, costOf, moveItem, view, TYPES, VISIBLE_TYPES
} from './core.js';
import {
  $, $$, html, raw, icon, money, qty, pct, sum, round, parseNum, normalize, addDays, dayStart, fmtDateTime,
  toast, errMsg, openModal, confirmDialog, formDialog, createCombo, downloadFile, toCSV, isoDay
} from './ui.js';

const byId = (list, id) => list.find(x => String(x.id) === String(id));
const lowPill = (low, okText = 'متاح', lowText = 'تحت الحد') =>
  html`<span class="pill ${low ? 'low' : 'ok'}">${low ? lowText : okText}</span>`;
const needFirst = (text, to, label) => html`<section class="panel"><div class="empty">
  <p>${text}</p><button type="button" class="btn btn-green" data-act="go" data-to="${to}">${label}</button></div></section>`;
const numField = (id, name, label, placeholder = '0') => html`<div class="field"><label for="${id}">${label}</label>
  <input id="${id}" name="${name}" class="num-input" inputmode="decimal" maxlength="18" placeholder="${placeholder}" autocomplete="off"></div>`;
const searchBox = (count, label) => count > 6
  ? html`<input type="search" class="search" data-filter placeholder="بحث…" aria-label="${label}">` : '';

/* فلتر بحث بسيط داخل جدول: يخفي الصفوف غير المطابقة */
function filterRows(input) {
  const q = normalize(input.value);
  $$('tr[data-name]', input.closest('.panel')).forEach(tr => { tr.hidden = !!q && !tr.dataset.name.includes(q); });
}

/* ================= لوحة المتابعة (المصنع) ================= */
async function dashboard(page) {
  const [mats, costs, stock, sales] = await Promise.all([
    api.materials(), api.productCosts(), api.productStock(),
    api.allMovements({ types: ['sale'], from: addDays(new Date(), -30), withCost: true })
  ]);
  const aMats = mats.filter(m => !m.archived_at);
  const aProds = costs.filter(p => !p.archived_at);
  const balance = new Map(stock.map(s => [s.id, +s.balance]));
  const lowMats = aMats.filter(m => isLow(m.balance_kg, m.low_stock));
  const lowProds = stock.filter(s => !s.archived_at && isLow(s.balance, s.low_stock));
  const matsValue = sum(aMats, m => m.balance_kg * m.price_per_kg);
  const revenue = sum(sales, s => s.quantity * (s.unit_price || 0));
  const profit = revenue - sum(sales, s => s.quantity * (costOf(s) || 0));

  const start = !aMats.length && !aProds.length ? html`
    <section class="panel"><div class="panel-head"><h2>ابدأ من هنا</h2></div>
      <div class="panel-body"><ol class="steps">
        <li><div><strong>أضف الخامات</strong><span>بأسعارها وأرصدتها الافتتاحية — بالكيلو أو اللتر أو القطعة.</span></div>
          <button type="button" class="btn-sm btn-green" data-act="go" data-to="materials">الخامات</button></li>
        <li><div><strong>أضف المنتجات وتركيبة كل منتج</strong><span>التكلفة والربح يُحسبان تلقائيًا من أسعار الخامات.</span></div>
          <button type="button" class="btn-sm btn-ghost" data-act="go" data-to="products">المنتجات</button></li>
        <li><div><strong>سجّل الشراء والإنتاج</strong><span>الإنتاج يخصم الخامات من المخزن حسب التركيبة ويضيف العبوات للمحل.</span></div>
          <button type="button" class="btn-sm btn-ghost" data-act="go" data-to="production">الإنتاج</button></li>
      </ol></div></section>` : '';

  mount(page, html`
    <div class="page-head"><h1>لوحة المتابعة</h1><p>نظرة سريعة على المخزون والتكاليف والمبيعات.</p></div>
    <div class="cards">
      <button type="button" class="stat clickable" data-act="go" data-to="materials">
        <span class="k">${icon('mat')} قيمة مخزون الخامات</span>
        <span class="v">${qty(Math.round(matsValue))}<small> ج</small></span>
        <span class="s">${aMats.length} خامة</span></button>
      <button type="button" class="stat clickable" data-act="report" data-report="sales">
        <span class="k">${icon('coins')} مبيعات آخر 30 يوم</span>
        <span class="v">${qty(Math.round(revenue))}<small> ج</small></span>
        <span class="s ${profit < 0 ? 'neg' : ''}">الربح التقديري ${money(profit)}</span></button>
      <button type="button" class="stat clickable ${lowMats.length ? 'alert' : ''}" data-act="scroll" data-to="lowMats">
        <span class="k">${icon('alert')} خامات تحت الحد</span>
        <span class="v">${lowMats.length}</span>
        <span class="s">${lowMats.length ? 'تحتاج شراء' : 'كل الأرصدة كافية'}</span></button>
      <button type="button" class="stat clickable ${lowProds.length ? 'alert' : ''}" data-act="scroll" data-to="lowProds">
        <span class="k">${icon('store')} منتجات منخفضة بالمحل</span>
        <span class="v">${lowProds.length}</span>
        <span class="s">${aProds.length} منتج</span></button>
    </div>
    ${start}
    ${aProds.length ? html`<section class="panel">
      <div class="panel-head"><h2>تكلفة وربح المنتجات</h2><span class="pill ok">تُحسب لحظيًا من أسعار الخامات</span></div>
      <div class="panel-body flush">${table([
        { label: 'المنتج', cls: 'title-cell', cell: p => html`${p.name}${p.recipe_lines ? '' : html` <span class="pill void">بدون تركيبة</span>`}` },
        { label: 'رصيد المحل', cls: 'num', cell: p => html`${qty(balance.get(p.id) || 0)} عبوة` },
        { label: 'التكلفة', cell: p => html`<span class="cost-cell">${money(p.cost)}</span>` },
        { label: 'سعر البيع', cls: 'num', cell: p => money(p.sale_price) },
        { label: 'الربح', cls: 'num', cell: p => html`<span class="${+p.profit >= 0 ? 'profit-pos' : 'profit-neg'}">${money(p.profit)}</span>` },
        { label: 'الهامش', cls: 'num', cell: p => +p.sale_price > 0 ? pct(p.profit / p.sale_price * 100) : '—' }
      ], aProds)}</div></section>` : ''}
    ${lowMats.length ? html`<section class="panel" id="lowMats">
      <div class="panel-head"><h2>خامات قاربت على النفاد</h2><button type="button" class="link-btn" data-act="go" data-to="purchase">شراء خامات ${icon('back')}</button></div>
      <div class="panel-body flush">${table([
        { label: 'الخامة', cls: 'title-cell', cell: m => m.name },
        { label: 'الرصيد', cls: 'num', cell: m => html`${qty(m.balance_kg)} ${unitOf(m.unit).name}` },
        { label: 'حد التنبيه', cls: 'num muted', cell: m => html`${qty(m.low_stock)} ${unitOf(m.unit).name}` }
      ], lowMats)}</div></section>` : ''}
    ${lowProds.length ? html`<section class="panel" id="lowProds">
      <div class="panel-head"><h2>منتجات منخفضة بالمحل</h2><button type="button" class="link-btn" data-act="go" data-to="production">تسجيل إنتاج ${icon('back')}</button></div>
      <div class="panel-body flush">${table([
        { label: 'المنتج', cls: 'title-cell', cell: p => p.name },
        { label: 'الرصيد', cls: 'num', cell: p => html`${qty(p.balance)} عبوة` },
        { label: 'حد التنبيه', cls: 'num muted', cell: p => html`${qty(p.low_stock)} عبوة` }
      ], lowProds)}</div></section>` : ''}
  `, {
    click(act, id, btn) {
      if (act === 'go') go(btn.dataset.to);
      else if (act === 'report') go('reports', { report: btn.dataset.report });
      else if (act === 'scroll') {
        const el = document.getElementById(btn.dataset.to);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else go(btn.dataset.to === 'lowMats' ? 'materials' : 'products');
      }
    }
  });
}

/* ================= أرشفة / حذف / استرجاع (مشترك بين الخامات والمنتجات) ================= */
async function removeItem({ tableName, item, noun, usedIn }) {
  const ok = await confirmDialog({ title: `حذف ${noun}`, message: `حذف ${noun} «${item.name}»؟`, confirmText: 'حذف', danger: true });
  if (!ok) return;
  try {
    await run(sb.from(tableName).delete().eq('id', item.id));
    toast('تم الحذف.');
    reload();
    return;
  } catch (e) {
    if (e.code !== '23503') { console.error(e); toast(errMsg(e, 'تعذّر الحذف.'), true); return; }
  }
  // له حركات مسجلة (أو داخل في تركيبة): لا يُحذف نهائيًا حفاظًا على السجل — يُؤرشف
  try {
    const blockers = usedIn ? await usedIn() : [];
    if (blockers.length) {
      toast(`لا يمكن حذف «${item.name}» لأنها داخلة في تركيبة: ${blockers.join('، ')}.\nاحذفها من التركيبة أولًا.`, true);
      return;
    }
    const arch = await confirmDialog({
      title: 'أرشفة بدل الحذف',
      message: `«${item.name}» له حركات مسجلة، فلا يمكن حذفه نهائيًا حتى لا يضيع السجل.\n\nيمكن أرشفته: يختفي من القوائم وتبقى حركاته في السجل، ويمكن استرجاعه في أي وقت.`,
      confirmText: 'أرشفة'
    });
    if (!arch) return;
    await run(sb.from(tableName).update({ archived_at: new Date().toISOString() }).eq('id', item.id));
    toast('تمت الأرشفة.');
    reload();
  } catch (e) {
    console.error(e);
    toast(errMsg(e, 'تعذّرت الأرشفة.'), true);
  }
}

async function restoreItem(tableName, item) {
  try {
    await run(sb.from(tableName).update({ archived_at: null }).eq('id', item.id));
    toast('تم الاسترجاع.');
    reload();
  } catch (e) {
    console.error(e);
    toast(e.code === '23505' ? 'يوجد صنف نشط بنفس الاسم — غيّر اسمه أولًا ثم استرجع.' : errMsg(e), true);
  }
}

const archivedPanel = (title, rows, balanceCell) => rows.length ? html`
  <details class="panel archived"><summary>${title} (${rows.length})</summary>
    <div class="panel-body flush">${table([
      { label: 'الاسم', cls: 'title-cell', cell: r => r.name },
      { label: 'الرصيد', cls: 'num', cell: balanceCell },
      { label: 'إجراء', cls: 'actions', cell: () => html`<button type="button" class="btn-sm btn-ghost" data-act="restore">${icon('undo')}<span>استرجاع</span></button>` }
    ], rows, { rowAttrs: r => html`data-id="${r.id}"` })}</div></details>` : '';

/* ================= الخامات ================= */
async function materials(page) {
  const all = await api.materials();
  const active = all.filter(m => !m.archived_at);
  const archived = all.filter(m => m.archived_at);
  const totalValue = sum(active, m => m.balance_kg * m.price_per_kg);

  mount(page, html`
    <div class="page-head"><h1>الخامات</h1><p>عدّل سعر أي خامة — تتحدّث تكلفة كل المنتجات اللي فيها فورًا.</p></div>
    <section class="panel">
      <div class="panel-head"><h2>إضافة خامة جديدة</h2></div>
      <form class="panel-body form-grid" data-form="add" novalidate>
        <div class="field"><label for="m_name">اسم الخامة</label>
          <input id="m_name" name="name" maxlength="120" placeholder="مثال: يوريا" autocomplete="off"></div>
        <div class="field"><label for="m_unit">وحدة القياس</label>
          <select id="m_unit" name="unit">${UNIT_OPTIONS.map(o => html`<option value="${o.value}">${o.label}</option>`)}</select></div>
        ${numField('m_price', 'price', html`سعر <span data-u="per">الكيلو</span> (ج)`, '0.00')}
        ${numField('m_open', 'opening', html`الرصيد الافتتاحي (<span data-u="name">كجم</span>)`)}
        ${numField('m_low', 'low', html`حد التنبيه (<span data-u="name">كجم</span>)`)}
        <button type="submit" class="btn btn-green">إضافة الخامة</button>
      </form>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>قائمة الخامات <span class="count">${active.length}</span></h2>
        <div class="head-tools">
          <span class="muted small">قيمة المخزون: <strong class="num">${money(totalValue)}</strong></span>
          ${searchBox(active.length, 'بحث في الخامات')}
        </div></div>
      <div class="panel-body flush">${table([
        { label: 'الخامة', cls: 'title-cell', cell: m => m.name },
        { label: 'السعر', cls: 'num', cell: m => html`${money(m.price_per_kg)}<span class="muted small"> / ${unitOf(m.unit).name}</span>` },
        { label: 'الرصيد', cls: 'num', cell: m => html`${qty(m.balance_kg)} ${unitOf(m.unit).name}` },
        { label: 'القيمة', cls: 'num muted', cell: m => money(m.balance_kg * m.price_per_kg) },
        { label: 'الحالة', cell: m => lowPill(isLow(m.balance_kg, m.low_stock)) },
        {
          label: 'إجراءات', cls: 'actions', cell: () => html`
            <button type="button" class="btn-sm btn-ghost" data-act="edit">${icon('edit')}<span>تعديل</span></button>
            <button type="button" class="btn-sm btn-ghost" data-act="count">${icon('scale')}<span>جرد</span></button>
            <button type="button" class="btn-sm btn-danger icon-only" data-act="delete" aria-label="حذف الخامة" title="حذف">${icon('del')}</button>`
        }
      ], active, {
        empty: 'لا توجد خامات بعد — أضف أول خامة من النموذج أعلاه.',
        rowAttrs: m => html`data-id="${m.id}" data-name="${normalize(m.name)}"`
      })}</div>
    </section>
    ${archivedPanel('خامات مؤرشفة', archived, m => html`${qty(m.balance_kg)} ${unitOf(m.unit).name}`)}
  `, {
    change(e) {
      if (e.target.id !== 'm_unit') return;
      const u = unitOf(e.target.value);
      $$('[data-u=per]', view).forEach(s => { s.textContent = u.per; });
      $$('[data-u=name]', view).forEach(s => { s.textContent = u.name; });
    },
    input(e) { if (e.target.matches('[data-filter]')) filterRows(e.target); },
    submit(name, form, btn) {
      submitForm(form, btn, [
        { name: 'name', label: 'اسم الخامة', required: true },
        { name: 'price', label: 'السعر', type: 'number', min: 0, emptyValue: 0 },
        { name: 'opening', label: 'الرصيد الافتتاحي', type: 'number', min: 0, emptyValue: 0 },
        { name: 'low', label: 'حد التنبيه', type: 'number', min: 0, emptyValue: 0 }
      ], v => api.rpc('agro_create_material', {
        p_name: v.name, p_unit: form.elements.namedItem('unit').value,
        p_price: v.price, p_low_stock: v.low, p_opening_balance: v.opening
      }), 'تمت إضافة الخامة.');
    },
    async click(act, id) {
      const m = byId(all, id);
      if (!m) return;
      const u = unitOf(m.unit);
      if (act === 'edit') {
        const r = await formDialog({
          title: 'تعديل الخامة',
          fields: [
            { name: 'name', label: 'اسم الخامة', value: m.name, required: true, maxlength: 120 },
            { name: 'price', label: `سعر ${u.per} (ج)`, type: 'number', value: +m.price_per_kg, required: true, min: 0, hint: 'تغيير السعر ينعكس فورًا على تكلفة كل المنتجات.' },
            { name: 'low', label: `حد التنبيه (${u.name})`, type: 'number', value: +m.low_stock, min: 0, emptyValue: 0, hint: 'يظهر تنبيه عند وصول الرصيد لهذا الحد. صفر = بدون تنبيه.' }
          ],
          onSubmit: v => run(sb.from('agro_materials').update({ name: v.name, price_per_kg: v.price, low_stock: v.low }).eq('id', m.id))
        });
        if (r !== undefined) { toast('تم حفظ التعديلات.'); reload(); }
      } else if (act === 'count') {
        const r = await formDialog({
          title: `جرد: ${m.name}`,
          intro: 'اكتب الرصيد الفعلي الموجود في المخزن، والنظام يسجّل الفرق كتسوية جرد.',
          fields: [
            { type: 'static', label: 'الرصيد الدفتري الحالي', value: `${qty(m.balance_kg)} ${u.name}` },
            { name: 'actual', label: `الرصيد الفعلي (${u.name})`, type: 'number', required: true, min: 0 },
            { name: 'note', label: 'ملاحظة (اختياري)', maxlength: 200, placeholder: 'سبب الفرق إن وُجد' }
          ],
          submitText: 'تسجيل الجرد',
          onSubmit: async v => ({ diff: await api.rpc('agro_set_material_balance', { p_material_id: m.id, p_actual: v.actual, p_note: v.note || null }) })
        });
        if (r !== undefined) {
          const d = +r.diff || 0;
          toast(d === 0 ? 'الرصيد مطابق — لا توجد فروق.' : `تم تسجيل تسوية ${d > 0 ? '+' : ''}${qty(d)} ${u.name}.`);
          reload();
        }
      } else if (act === 'delete') {
        removeItem({
          tableName: 'agro_materials', item: m, noun: 'الخامة',
          usedIn: async () => (await run(sb.from('agro_recipe').select('agro_products(name,archived_at)').eq('material_id', m.id)))
            .map(x => x.agro_products).filter(p => p && !p.archived_at).map(p => p.name)
        });
      } else if (act === 'restore') {
        restoreItem('agro_materials', m);
      }
    }
  });
}

/* ================= المنتجات والتركيبة ================= */
function openRecipe(product, mats) {
  const activeMats = mats.filter(x => !x.archived_at);
  let combo = null;
  const m = openModal({ title: `تركيبة: ${product.name}`, size: 'lg', onClose: () => combo?.destroy() });

  async function load() {
    combo?.destroy();
    combo = null;
    m.body.innerHTML = html`<div class="state small"><div class="spinner"></div></div>`;
    let lines;
    try { lines = await api.recipe(product.id); }
    catch (e) {
      console.error(e);
      m.body.innerHTML = html`<div class="state small error"><p>${errMsg(e, 'تعذّر تحميل التركيبة.')}</p>
        <button type="button" class="btn btn-ghost" data-x="retry">إعادة المحاولة</button></div>`;
      return;
    }
    const total = sum(lines, l => l.quantity_kg * l.agro_materials.price_per_kg);
    const profit = product.sale_price - total;
    const used = new Set(lines.map(l => l.material_id));
    const avail = activeMats.filter(x => !used.has(x.id));
    m.body.innerHTML = html`
      <div class="recipe-lines">
        ${lines.length ? lines.map(l => {
          const u = unitOf(l.agro_materials.unit);
          return html`<div class="recipe-line" data-lid="${l.id}" data-factor="${u.factor}">
            <span class="nm">${l.agro_materials.name}</span>
            <span class="rq"><input class="inline-input num-input" inputmode="decimal" maxlength="14"
              aria-label="كمية ${l.agro_materials.name} (${u.small})" value="${round(l.quantity_kg * u.factor, 3)}">
              <span class="muted small">${u.small}</span></span>
            <span class="rp muted small">× ${money(l.agro_materials.price_per_kg)}/${u.name}</span>
            <span class="cost-cell">${money(l.quantity_kg * l.agro_materials.price_per_kg)}</span>
            <span class="ra">
              <button type="button" class="btn-sm btn-ghost" data-x="save">حفظ</button>
              <button type="button" class="btn-sm btn-danger icon-only" data-x="del" aria-label="حذف ${l.agro_materials.name} من التركيبة" title="حذف">${icon('del')}</button>
            </span></div>`;
        }) : html`<p class="muted">لا توجد خامات في تركيبة هذا المنتج بعد.</p>`}
      </div>
      <div class="recipe-total">
        <div><span>تكلفة العبوة</span><strong class="num">${money(total)}</strong></div>
        <div><span>سعر البيع</span><strong class="num">${money(product.sale_price)}</strong></div>
        <div class="${profit >= 0 ? 'profit-pos' : 'profit-neg'}"><span>الربح</span>
          <strong class="num">${money(profit)}${+product.sale_price > 0 ? html` (${pct(profit / product.sale_price * 100)})` : ''}</strong></div>
      </div>
      <form class="recipe-add" novalidate>
        <h4>إضافة خامة للتركيبة</h4>
        ${avail.length ? html`<div class="form-grid">
          <div class="field"><label for="r_mat">الخامة</label><div id="r_mat_host"></div></div>
          <div class="field"><label for="r_qty">الكمية في العبوة (<span id="r_unit">—</span>)</label>
            <input id="r_qty" class="num-input" inputmode="decimal" maxlength="14" placeholder="0" autocomplete="off"></div>
          <button type="submit" class="btn btn-green">إضافة</button>
        </div>` : html`<p class="muted">${activeMats.length ? 'كل الخامات مضافة للتركيبة بالفعل.' : 'أضف خامات أولًا من صفحة الخامات.'}</p>`}
      </form>`;
    if (avail.length) {
      const showUnit = v => { $('#r_unit', m.body).textContent = v ? unitOf(byId(avail, v).unit).small : '—'; };
      combo = createCombo($('#r_mat_host', m.body), {
        id: 'r_mat',
        options: avail.map(x => ({ value: x.id, label: x.name, hint: `${money(x.price_per_kg)}/${unitOf(x.unit).name}` })),
        onChange: showUnit
      });
      showUnit(combo.value);
    }
  }

  const changed = async msg => { toast(msg); await load(); reload(); };
  const readQty = (input, factor) => {
    const small = parseNum(input.value);
    if (Number.isNaN(small) || small <= 0) { toast('اكتب كمية صحيحة أكبر من صفر.', true); input.focus(); return null; }
    const base = round(small / factor, 4);
    if (base <= 0) { toast('الكمية صغيرة جدًا.', true); input.focus(); return null; }
    return base;
  };

  m.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]');
    if (!b || b.disabled) return;
    if (b.dataset.x === 'retry') { load(); return; }
    const line = b.closest('.recipe-line');
    if (!line) return;
    const name = $('.nm', line).textContent;
    if (b.dataset.x === 'save') {
      const q = readQty($('input', line), +line.dataset.factor);
      if (q == null) return;
      b.disabled = true;
      try {
        await run(sb.from('agro_recipe').update({ quantity_kg: q }).eq('id', line.dataset.lid));
        await changed('تم تحديث الكمية.');
      } catch (err) { console.error(err); toast(errMsg(err, 'تعذّر التحديث.'), true); b.disabled = false; }
    } else if (b.dataset.x === 'del') {
      if (!await confirmDialog({ title: 'حذف من التركيبة', message: `حذف «${name}» من تركيبة ${product.name}؟`, confirmText: 'حذف', danger: true })) return;
      try {
        await run(sb.from('agro_recipe').delete().eq('id', line.dataset.lid));
        await changed('تم الحذف من التركيبة.');
      } catch (err) { console.error(err); toast(errMsg(err, 'تعذّر الحذف.'), true); }
    }
  });
  m.body.addEventListener('submit', async e => {
    e.preventDefault();
    if (!combo) return;
    const mat = combo.value ? byId(activeMats, combo.value) : null;
    if (!mat) { toast('اختر الخامة.', true); combo.focus(); return; }
    const q = readQty($('#r_qty', m.body), unitOf(mat.unit).factor);
    if (q == null) return;
    const btn = $('[type=submit]', e.target);
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await run(sb.from('agro_recipe').insert({ product_id: product.id, material_id: mat.id, quantity_kg: q }));
      await changed('تمت إضافة الخامة للتركيبة.');
    } catch (err) {
      console.error(err);
      toast(err.code === '23505' ? 'الخامة موجودة بالفعل في التركيبة.' : errMsg(err, 'تعذّرت الإضافة.'), true);
      btn.disabled = false;
    }
  });
  load();
}

async function products(page) {
  const [costs, stock, mats] = await Promise.all([api.productCosts(), api.productStock(), api.materials()]);
  const balance = new Map(stock.map(s => [s.id, +s.balance]));
  const active = costs.filter(p => !p.archived_at);
  const archived = costs.filter(p => p.archived_at);

  mount(page, html`
    <div class="page-head"><h1>المنتجات والتركيبة</h1><p>حدّد خامات كل منتج وكمياتها — التكلفة والربح يُحسبان لحظيًا.</p></div>
    <section class="panel">
      <div class="panel-head"><h2>إضافة منتج جديد</h2></div>
      <form class="panel-body form-grid" data-form="add" novalidate>
        <div class="field"><label for="p_name">اسم المنتج</label>
          <input id="p_name" name="name" maxlength="120" placeholder="مثال: هيوماكس 1 كجم" autocomplete="off"></div>
        ${numField('p_price', 'price', 'سعر البيع (ج)', '0.00')}
        ${numField('p_low', 'low', 'حد التنبيه بالمحل (عبوة)')}
        <button type="submit" class="btn btn-green">إضافة المنتج</button>
      </form>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>المنتجات <span class="count">${active.length}</span></h2>
        <div class="head-tools">${searchBox(active.length, 'بحث في المنتجات')}</div></div>
      <div class="panel-body flush">${table([
        { label: 'المنتج', cls: 'title-cell', cell: p => html`${p.name}${p.recipe_lines ? '' : html` <span class="pill void">بدون تركيبة</span>`}` },
        { label: 'رصيد المحل', cls: 'num', cell: p => html`${qty(balance.get(p.id) || 0)} عبوة` },
        { label: 'التكلفة', cell: p => html`<span class="cost-cell">${money(p.cost)}</span>` },
        { label: 'سعر البيع', cls: 'num', cell: p => money(p.sale_price) },
        {
          label: 'الربح', cls: 'num', cell: p => html`<span class="${+p.profit >= 0 ? 'profit-pos' : 'profit-neg'}">${money(p.profit)}</span>${
            +p.sale_price > 0 ? html`<span class="muted small"> (${pct(p.profit / p.sale_price * 100)})</span>` : ''}`
        },
        {
          label: 'إجراءات', cls: 'actions', cell: () => html`
            <button type="button" class="btn-sm btn-green" data-act="recipe">التركيبة</button>
            <button type="button" class="btn-sm btn-ghost" data-act="edit">${icon('edit')}<span>تعديل</span></button>
            <button type="button" class="btn-sm btn-danger icon-only" data-act="delete" aria-label="حذف المنتج" title="حذف">${icon('del')}</button>`
        }
      ], active, {
        empty: 'لا توجد منتجات بعد — أضف أول منتج من النموذج أعلاه.',
        rowAttrs: p => html`data-id="${p.id}" data-name="${normalize(p.name)}"`
      })}</div>
    </section>
    ${archivedPanel('منتجات مؤرشفة', archived, p => html`${qty(balance.get(p.id) || 0)} عبوة`)}
  `, {
    input(e) { if (e.target.matches('[data-filter]')) filterRows(e.target); },
    submit(name, form, btn) {
      submitForm(form, btn, [
        { name: 'name', label: 'اسم المنتج', required: true },
        { name: 'price', label: 'سعر البيع', type: 'number', min: 0, emptyValue: 0 },
        { name: 'low', label: 'حد التنبيه', type: 'number', min: 0, emptyValue: 0 }
      ], v => run(sb.from('agro_products').insert({ name: v.name, sale_price: v.price, low_stock: v.low })),
      'تمت إضافة المنتج — حدّد تركيبته من زر «التركيبة».');
    },
    async click(act, id) {
      const p = byId(costs, id);
      if (!p) return;
      if (act === 'recipe') openRecipe(p, mats);
      else if (act === 'edit') {
        const r = await formDialog({
          title: 'تعديل المنتج',
          fields: [
            { name: 'name', label: 'اسم المنتج', value: p.name, required: true, maxlength: 120 },
            { name: 'price', label: 'سعر البيع (ج)', type: 'number', value: +p.sale_price, required: true, min: 0 },
            { name: 'low', label: 'حد التنبيه بالمحل (عبوة)', type: 'number', value: +p.low_stock, min: 0, emptyValue: 0, hint: 'يظهر تنبيه للمحل عند وصول الرصيد لهذا الحد. صفر = بدون تنبيه.' }
          ],
          onSubmit: v => run(sb.from('agro_products').update({ name: v.name, sale_price: v.price, low_stock: v.low }).eq('id', p.id))
        });
        if (r !== undefined) { toast('تم حفظ التعديلات.'); reload(); }
      } else if (act === 'delete') {
        removeItem({ tableName: 'agro_products', item: p, noun: 'المنتج' });
      } else if (act === 'restore') {
        restoreItem('agro_products', p);
      }
    }
  });
}

/* ================= شراء / صرف / إنتاج / بيع ================= */
const moveClicks = rows => async (act, id, btn) => {
  if (act === 'void') { if (await voidMove(id, rows)) reload(); }
  else if (act === 'all-moves') go('movements');
  else if (act === 'go') go(btn.dataset.to);
};
const matOptions = list => list.map(m => ({ value: m.id, label: m.name, hint: `${qty(m.balance_kg)} ${unitOf(m.unit).name}` }));
const prodOptions = list => list.map(p => ({ value: p.id, label: p.name, hint: `${qty(p.balance)} عبوة` }));

async function purchase(page) {
  const [mats, recent] = await Promise.all([api.materials(), api.movements({ types: ['purchase'], limit: 8 })]);
  const active = mats.filter(m => !m.archived_at);
  let combo = null;

  const sync = () => {
    const m = combo?.value ? byId(active, combo.value) : null;
    const u = unitOf(m?.unit);
    $('#b_unit').textContent = m ? u.name : '—';
    $('#b_per').textContent = m ? u.per : 'الوحدة';
    const q = parseNum($('#b_qty').value), p = parseNum($('#b_price').value);
    $('#b_hint').textContent = !m ? 'اختر الخامة لعرض السعر والرصيد الحاليين.'
      : `السعر الحالي: ${money(m.price_per_kg)}/${u.name} — الرصيد: ${qty(m.balance_kg)} ${u.name}`
        + (q > 0 && p >= 0 ? ` — إجمالي الفاتورة: ${money(q * p)}` : '');
  };

  if (!mount(page, html`
    <div class="page-head"><h1>شراء خامات</h1><p>يزوّد الرصيد ويحدّث سعر الخامة — وينعكس السعر الجديد فورًا على تكلفة كل المنتجات.</p></div>
    ${active.length ? html`<section class="panel"><form class="panel-body" data-form="buy" novalidate>
      <div class="form-grid">
        <div class="field span2"><label for="b_mat">الخامة</label><div id="b_mat_host"></div></div>
        ${numField('b_qty', 'qty', html`الكمية (<span id="b_unit">—</span>)`)}
        ${numField('b_price', 'price', html`سعر <span id="b_per">الوحدة</span> في الفاتورة (ج)`, '0.00')}
        <div class="field span2"><label for="b_note">ملاحظة (اختياري)</label>
          <input id="b_note" name="note" maxlength="200" placeholder="رقم الفاتورة / المورد" autocomplete="off"></div>
        <button type="submit" class="btn btn-green">تسجيل الشراء</button>
      </div>
      <p class="form-hint" id="b_hint"></p>
    </form></section>` : needFirst('لا توجد خامات بعد.', 'materials', 'إضافة خامة')}
    ${recentPanel('آخر المشتريات', recent)}
  `, {
    click: moveClicks(recent),
    input: () => { if (combo) sync(); },
    submit(name, form, btn) {
      if (!combo?.value) { toast('اختر الخامة.', true); combo?.focus(); return; }
      const mid = combo.value;
      submitForm(form, btn, [
        { name: 'qty', label: 'الكمية', type: 'number', required: true, gt: 0 },
        { name: 'price', label: 'السعر', type: 'number', required: true, min: 0 },
        { name: 'note', label: 'ملاحظة' }
      ], v => api.rpc('agro_record_purchase', { p_material_id: mid, p_quantity: v.qty, p_price_per_kg: v.price, p_note: v.note || null }),
      'تم تسجيل الشراء وتحديث الرصيد والسعر.');
    }
  })) return;
  if (!active.length) return;
  const setPrice = v => { const m = v ? byId(active, v) : null; $('#b_price').value = m && +m.price_per_kg ? +m.price_per_kg : ''; };
  combo = viewCombo('#b_mat_host', {
    id: 'b_mat', options: matOptions(active), value: page.opts.materialId ?? null,
    onChange: v => { setPrice(v); sync(); }
  });
  if (combo.value) setPrice(combo.value);
  sync();
}

async function issue(page) {
  const [mats, recent] = await Promise.all([api.materials(), api.movements({ types: ['issue'], limit: 8 })]);
  const active = mats.filter(m => !m.archived_at);
  let combo = null;

  const sync = () => {
    const m = combo?.value ? byId(active, combo.value) : null;
    const u = unitOf(m?.unit);
    $('#i_unit').textContent = m ? u.name : '—';
    $('#i_hint').textContent = m ? `الرصيد المتاح: ${qty(m.balance_kg)} ${u.name}` : 'اختر الخامة لعرض الرصيد المتاح.';
  };

  if (!mount(page, html`
    <div class="page-head"><h1>صرف خامات</h1><p>صرف يدوي من مخزن المصنع (هالك، عينات، استخدام خارج الإنتاج). خامات الإنتاج تُخصم تلقائيًا من صفحة «تسجيل إنتاج».</p></div>
    ${active.length ? html`<section class="panel"><form class="panel-body" data-form="issue" novalidate>
      <div class="form-grid">
        <div class="field span2"><label for="i_mat">الخامة</label><div id="i_mat_host"></div></div>
        ${numField('i_qty', 'qty', html`الكمية المصروفة (<span id="i_unit">—</span>)`)}
        <div class="field span2"><label for="i_note">السبب / ملاحظة</label>
          <input id="i_note" name="note" maxlength="200" placeholder="مثال: هالك، عينة لعميل" autocomplete="off"></div>
        <button type="submit" class="btn btn-green">تسجيل الصرف</button>
      </div>
      <p class="form-hint" id="i_hint"></p>
    </form></section>` : needFirst('لا توجد خامات بعد.', 'materials', 'إضافة خامة')}
    ${recentPanel('آخر عمليات الصرف', recent, { prices: false })}
  `, {
    click: moveClicks(recent),
    submit(name, form, btn) {
      const m = combo?.value ? byId(active, combo.value) : null;
      if (!m) { toast('اختر الخامة.', true); combo?.focus(); return; }
      const u = unitOf(m.unit);
      submitForm(form, btn, [
        {
          name: 'qty', label: 'الكمية', type: 'number', required: true, gt: 0, max: +m.balance_kg,
          maxMsg: `الكمية أكبر من الرصيد المتاح (${qty(m.balance_kg)} ${u.name}).`
        },
        { name: 'note', label: 'ملاحظة' }
      ], v => run(sb.from('agro_movements').insert({ type: 'issue', material_id: m.id, quantity: v.qty, note: v.note || null })),
      'تم تسجيل الصرف وخصمه من المخزن.');
    }
  })) return;
  if (!active.length) return;
  combo = viewCombo('#i_mat_host', { id: 'i_mat', options: matOptions(active), onChange: sync });
  sync();
}

async function production(page) {
  const [stock, mats, recent] = await Promise.all([
    api.productStock(), api.materials(), api.movements({ types: ['production'], limit: 8 })
  ]);
  const active = stock.filter(p => !p.archived_at);
  const matById = new Map(mats.map(m => [m.id, m]));
  const recipes = new Map();
  let combo = null;
  let previewToken = 0;

  async function preview() {
    const box = $('#pr_preview');
    if (!box) return;
    const token = ++previewToken;
    const pid = combo?.value;
    const consume = $('#pr_consume').checked;
    const n = parseNum($('#pr_qty').value);
    const p = pid ? byId(active, pid) : null;
    $('#pr_hint').textContent = p ? `رصيد المحل الحالي: ${qty(p.balance)} عبوة` : 'اختر المنتج.';
    if (!p || !consume) { box.innerHTML = ''; return; }
    let lines = recipes.get(pid);
    if (!lines) {
      box.innerHTML = html`<p class="muted small">جاري تحميل التركيبة…</p>`;
      try { lines = await api.recipe(pid); recipes.set(pid, lines); }
      catch (e) {
        if (token === previewToken && page.alive()) box.innerHTML = html`<p class="form-warn">${errMsg(e, 'تعذّر تحميل التركيبة.')}</p>`;
        return;
      }
      if (token !== previewToken || !page.alive()) return;
    }
    if (!lines.length) {
      box.innerHTML = html`<p class="form-warn">هذا المنتج بدون تركيبة — أضف التركيبة من صفحة المنتجات، أو ألغِ خيار خصم الخامات.</p>`;
      return;
    }
    const has = n > 0;
    box.innerHTML = html`<h4>${has ? `الخامات المطلوبة لإنتاج ${qty(n)} عبوة` : 'تركيبة العبوة الواحدة — اكتب الكمية لحساب المطلوب'}</h4>
      ${table([
        { label: 'الخامة', cls: 'title-cell', cell: l => l.agro_materials.name },
        { label: has ? 'المطلوب' : 'للعبوة', cls: 'num', cell: l => html`${qty(round(l.quantity_kg * (has ? n : 1), 4))} ${unitOf(l.agro_materials.unit).name}` },
        { label: 'المتاح', cls: 'num', cell: l => html`${qty(matById.get(l.material_id)?.balance_kg ?? 0)} ${unitOf(l.agro_materials.unit).name}` },
        has && {
          label: 'الحالة', cell: l => {
            const short = round(l.quantity_kg * n, 4) > +(matById.get(l.material_id)?.balance_kg ?? 0);
            return html`<span class="pill ${short ? 'low' : 'ok'}">${short ? 'لا يكفي' : 'يكفي'}</span>`;
          }
        }
      ], lines)}`;
  }

  if (!mount(page, html`
    <div class="page-head"><h1>تسجيل إنتاج</h1><p>يضيف العبوات المنتَجة لمخزون المحل، ويخصم خاماتها من مخزن المصنع حسب التركيبة.</p></div>
    ${active.length ? html`<section class="panel"><form class="panel-body" data-form="produce" novalidate>
      <div class="form-grid">
        <div class="field span2"><label for="pr_prod">المنتج</label><div id="pr_prod_host"></div></div>
        ${numField('pr_qty', 'qty', 'الكمية المنتَجة (عبوة)')}
        <div class="field span2"><label for="pr_note">ملاحظة (اختياري)</label>
          <input id="pr_note" name="note" maxlength="200" placeholder="رقم التشغيلة" autocomplete="off"></div>
        <button type="submit" class="btn btn-green">تسجيل الإنتاج</button>
      </div>
      <label class="check"><input type="checkbox" id="pr_consume" checked> خصم الخامات من المخزن تلقائيًا حسب التركيبة</label>
      <p class="form-hint" id="pr_hint"></p>
      <div id="pr_preview" class="preview"></div>
    </form></section>` : needFirst('لا توجد منتجات بعد.', 'products', 'إضافة منتج')}
    ${recentPanel('آخر عمليات الإنتاج', recent, { prices: false })}
  `, {
    click: moveClicks(recent),
    input: e => { if (e.target.id === 'pr_qty') preview(); },
    change: e => { if (e.target.id === 'pr_consume') preview(); },
    submit(name, form, btn) {
      if (!combo?.value) { toast('اختر المنتج.', true); combo?.focus(); return; }
      const pid = combo.value;
      const consume = $('#pr_consume').checked;
      submitForm(form, btn, [
        { name: 'qty', label: 'الكمية', type: 'number', required: true, gt: 0 },
        { name: 'note', label: 'ملاحظة' }
      ], v => api.rpc('agro_record_production', { p_product_id: pid, p_quantity: v.qty, p_note: v.note || null, p_consume: consume }),
      consume ? 'تم تسجيل الإنتاج وخصم الخامات حسب التركيبة.' : 'تم تسجيل الإنتاج (بدون خصم خامات).');
    }
  })) return;
  if (!active.length) return;
  combo = viewCombo('#pr_prod_host', { id: 'pr_prod', options: prodOptions(active), value: page.opts.productId ?? null, onChange: () => preview() });
  preview();
}

/* ================= مخزون المنتجات (المحل) ================= */
async function storeProducts(page) {
  const stock = (await api.productStock()).filter(p => !p.archived_at);
  const low = stock.filter(p => isLow(p.balance, p.low_stock));

  mount(page, html`
    <div class="page-head"><h1>مخزون المنتجات</h1><p>الأرصدة المتاحة للبيع في المحل.</p></div>
    <div class="cards">
      <div class="stat"><span class="k">${icon('box')} عدد المنتجات</span><span class="v">${stock.length}</span></div>
      <div class="stat ${low.length ? 'alert' : ''}"><span class="k">${icon('alert')} منتجات منخفضة</span><span class="v">${low.length}</span></div>
      <div class="stat"><span class="k">${icon('coins')} قيمة المخزون بسعر البيع</span>
        <span class="v">${qty(Math.round(sum(stock, p => p.balance * p.sale_price)))}<small> ج</small></span></div>
    </div>
    <section class="panel">
      <div class="panel-head"><h2>المنتجات <span class="count">${stock.length}</span></h2>
        <div class="head-tools">${searchBox(stock.length, 'بحث في المنتجات')}</div></div>
      <div class="panel-body flush">${table([
        { label: 'المنتج', cls: 'title-cell', cell: p => p.name },
        { label: 'الرصيد المتاح', cls: 'num', cell: p => html`${qty(p.balance)} عبوة` },
        { label: 'سعر البيع', cls: 'num', cell: p => money(p.sale_price) },
        { label: 'الحالة', cell: p => lowPill(isLow(p.balance, p.low_stock), 'متاح', 'منخفض') },
        {
          label: 'إجراء', cls: 'actions', cell: () => html`
            <button type="button" class="btn-sm btn-green" data-act="sell">بيع</button>
            <button type="button" class="btn-sm btn-ghost" data-act="count">${icon('scale')}<span>جرد</span></button>`
        }
      ], stock, {
        empty: 'لا توجد منتجات بعد — تُضاف المنتجات من حساب المصنع.',
        rowAttrs: p => html`data-id="${p.id}" data-name="${normalize(p.name)}"`
      })}</div>
    </section>
  `, {
    input(e) { if (e.target.matches('[data-filter]')) filterRows(e.target); },
    async click(act, id) {
      const p = byId(stock, id);
      if (!p) return;
      if (act === 'sell') { go('sale', { productId: p.id }); return; }
      if (act !== 'count') return;
      const r = await formDialog({
        title: `جرد: ${p.name}`,
        intro: 'اكتب عدد العبوات الموجودة فعليًا في المحل، والنظام يسجّل الفرق كتسوية جرد.',
        fields: [
          { type: 'static', label: 'الرصيد الدفتري الحالي', value: `${qty(p.balance)} عبوة` },
          { name: 'actual', label: 'الرصيد الفعلي (عبوة)', type: 'number', required: true, min: 0 },
          { name: 'note', label: 'ملاحظة (اختياري)', maxlength: 200, placeholder: 'سبب الفرق إن وُجد' }
        ],
        submitText: 'تسجيل الجرد',
        onSubmit: async v => ({ diff: await api.rpc('agro_set_product_balance', { p_product_id: p.id, p_actual: v.actual, p_note: v.note || null }) })
      });
      if (r !== undefined) {
        const d = +r.diff || 0;
        toast(d === 0 ? 'الرصيد مطابق — لا توجد فروق.' : `تم تسجيل تسوية ${d > 0 ? '+' : ''}${qty(d)} عبوة.`);
        reload();
      }
    }
  });
}

/* ================= تسجيل بيع (المحل) ================= */
async function sale(page) {
  const [stockAll, recent] = await Promise.all([api.productStock(), api.movements({ types: ['sale'], limit: 8 })]);
  const stock = stockAll.filter(p => !p.archived_at);
  let combo = null;

  const sync = () => {
    const p = combo?.value ? byId(stock, combo.value) : null;
    const q = parseNum($('#s_qty').value), pr = parseNum($('#s_price').value);
    $('#s_hint').textContent = !p ? 'اختر المنتج لعرض الرصيد والسعر.'
      : `الرصيد المتاح: ${qty(p.balance)} عبوة` + (q > 0 && pr >= 0 ? ` — إجمالي البيع: ${money(q * pr)}` : '');
  };

  if (!mount(page, html`
    <div class="page-head"><h1>تسجيل بيع</h1><p>يُخصم من مخزون المحل ويُسجَّل بسعر البيع الفعلي.</p></div>
    ${stock.length ? html`<section class="panel"><form class="panel-body" data-form="sell" novalidate>
      <div class="form-grid">
        <div class="field span2"><label for="s_prod">المنتج</label><div id="s_prod_host"></div></div>
        ${numField('s_qty', 'qty', 'الكمية المباعة (عبوة)')}
        ${numField('s_price', 'price', 'سعر العبوة (ج)', '0.00')}
        <div class="field span2"><label for="s_note">ملاحظة (اختياري)</label>
          <input id="s_note" name="note" maxlength="200" placeholder="العميل / رقم الفاتورة" autocomplete="off"></div>
        <button type="submit" class="btn btn-green">تسجيل البيع</button>
      </div>
      <p class="form-hint" id="s_hint"></p>
    </form></section>` : html`<section class="panel"><div class="empty">لا توجد منتجات بعد — تُضاف المنتجات من حساب المصنع.</div></section>`}
    ${recentPanel('آخر المبيعات', recent)}
  `, {
    click: moveClicks(recent),
    input: () => { if (combo) sync(); },
    submit(name, form, btn) {
      const p = combo?.value ? byId(stock, combo.value) : null;
      if (!p) { toast('اختر المنتج.', true); combo?.focus(); return; }
      submitForm(form, btn, [
        {
          name: 'qty', label: 'الكمية', type: 'number', required: true, gt: 0, max: +p.balance,
          maxMsg: `الكمية أكبر من الرصيد المتاح (${qty(p.balance)} عبوة).`
        },
        { name: 'price', label: 'سعر العبوة', type: 'number', required: true, min: 0 },
        { name: 'note', label: 'ملاحظة' }
      ], v => run(sb.from('agro_movements').insert({ type: 'sale', product_id: p.id, quantity: v.qty, unit_price: v.price, note: v.note || null })),
      (r, v) => `تم تسجيل البيع — الإجمالي ${money(v.qty * v.price)}.`);
    }
  })) return;
  if (!stock.length) return;
  const setPrice = v => { const p = v ? byId(stock, v) : null; $('#s_price').value = p ? +p.sale_price : ''; };
  combo = viewCombo('#s_prod_host', {
    id: 's_prod', options: prodOptions(stock), value: page.opts.productId ?? null,
    onChange: v => { setPrice(v); sync(); }
  });
  if (combo.value) setPrice(combo.value);
  sync();
}

/* ================= كل الحركات ================= */
const PAGE_SIZE = 50;
const mvFilter = { from: '', to: '', type: '', item: '', voided: false, limit: PAGE_SIZE };

function mvQuery() {
  const item = mvFilter.item;
  return {
    types: mvFilter.type ? [mvFilter.type] : VISIBLE_TYPES[ctx.role],
    from: mvFilter.from ? dayStart(mvFilter.from) : null,
    to: mvFilter.to ? addDays(dayStart(mvFilter.to), 1) : null,
    includeVoided: mvFilter.voided,
    materialId: item.startsWith('m') ? +item.slice(1) : null,
    productId: item.startsWith('p') ? +item.slice(1) : null
  };
}

export const movesToCSV = rows => toCSV(
  ['التاريخ', 'النوع', 'الصنف', 'الكمية', 'الوحدة', 'السعر', 'القيمة', 'ملاحظة', 'الحالة'],
  rows.map(m => {
    const it = moveItem(m);
    return [fmtDateTime(m.created_at), TYPES[m.type]?.label || m.type, it.name, +m.quantity, it.unit,
      m.unit_price != null ? +m.unit_price : '', m.unit_price != null ? round(m.unit_price * m.quantity, 2) : '',
      m.note || '', m.voided_at ? 'ملغاة' : ''];
  }));

async function movements(page) {
  const isFactory = ctx.role === 'factory';
  const [rowsPlus, prods, mats] = await Promise.all([
    api.movements({ ...mvQuery(), limit: mvFilter.limit + 1 }),
    api.productStock(),
    isFactory ? api.materials() : Promise.resolve([])
  ]);
  const hasMore = rowsPlus.length > mvFilter.limit;
  const rows = rowsPlus.slice(0, mvFilter.limit);
  const items = [
    ...mats.map(m => ({ value: 'm' + m.id, label: m.name, hint: 'خامة' })),
    ...prods.map(p => ({ value: 'p' + p.id, label: p.name, hint: 'منتج' }))
  ];
  const filtered = !!(mvFilter.from || mvFilter.to || mvFilter.type || mvFilter.item || mvFilter.voided);
  const apply = patch => { Object.assign(mvFilter, patch, { limit: PAGE_SIZE }); reload(); };

  if (!mount(page, html`
    <div class="page-head with-actions">
      <div><h1>كل الحركات</h1><p>الحركات لا تُحذف — عند الخطأ تُلغى وتبقى ظاهرة في السجل كحركة ملغاة.</p></div>
      <div class="head-actions no-print">
        <button type="button" class="btn btn-ghost" data-act="csv">${icon('down')} تصدير Excel</button>
        <button type="button" class="btn btn-ghost" data-act="print">${icon('print')} طباعة</button>
      </div>
    </div>
    <section class="panel no-print"><div class="panel-body filters">
      <div class="field"><label for="f_from">من تاريخ</label><input type="date" id="f_from" value="${mvFilter.from}"></div>
      <div class="field"><label for="f_to">إلى تاريخ</label><input type="date" id="f_to" value="${mvFilter.to}"></div>
      <div class="field"><label for="f_type">النوع</label><select id="f_type">
        <option value="">كل الأنواع</option>
        ${VISIBLE_TYPES[ctx.role].map(t => html`<option value="${t}" ${t === mvFilter.type ? raw('selected') : ''}>${TYPES[t].label}</option>`)}
      </select></div>
      <div class="field"><label for="f_item">الصنف</label><div id="f_item_host"></div></div>
      <label class="check"><input type="checkbox" id="f_voided" ${mvFilter.voided ? raw('checked') : ''}> إظهار الملغاة</label>
      ${filtered ? html`<button type="button" class="btn-sm btn-ghost" data-act="reset">مسح الفلاتر</button>` : ''}
    </div></section>
    <section class="panel">
      <div class="panel-head"><h2>الحركات <span class="count">${rows.length}${hasMore ? '+' : ''}</span></h2></div>
      <div class="panel-body flush">${movesTable(rows, { empty: filtered ? 'لا توجد حركات مطابقة للفلاتر.' : 'لا توجد حركات بعد.' })}</div>
      ${hasMore ? html`<div class="more-row no-print"><button type="button" class="btn btn-ghost" data-act="more">تحميل المزيد</button></div>` : ''}
    </section>
  `, {
    change(e) {
      const t = e.target;
      if (t.id === 'f_from') apply({ from: t.value });
      else if (t.id === 'f_to') apply({ to: t.value });
      else if (t.id === 'f_type') apply({ type: t.value });
      else if (t.id === 'f_voided') apply({ voided: t.checked });
    },
    async click(act, id, btn) {
      if (act === 'void') { if (await voidMove(id, rows)) reload(); }
      else if (act === 'reset') apply({ from: '', to: '', type: '', item: '', voided: false });
      else if (act === 'more') { mvFilter.limit += PAGE_SIZE; reload(); }
      else if (act === 'print') window.print();
      else if (act === 'csv') {
        btn.disabled = true;
        try {
          const all = await api.allMovements(mvQuery());
          downloadFile(`agro-jump-movements-${isoDay(new Date())}.csv`, movesToCSV(all), 'text/csv;charset=utf-8');
        } catch (e) { console.error(e); toast(errMsg(e, 'تعذّر التصدير.'), true); }
        btn.disabled = false;
      }
    }
  })) return;
  viewCombo('#f_item_host', {
    id: 'f_item', options: items, value: mvFilter.item || null, placeholder: 'كل الأصناف',
    onChange: v => apply({ item: v || '' })
  });
}

export const PAGES = {
  dashboard, materials, products, purchase, issue, production,
  store_products: storeProducts, sale, movements
};
