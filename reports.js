// التقارير: مبيعات وأرباح، حركة الخامات، تكلفة المنتجات، المخزون، ونسخة احتياطية
import { sb } from './auth.js';
import { ctx, api, run, go, reload, mount, table, costOf, unitOf, isLow } from './core.js';
import {
  html, icon, money, qty, pct, sum, round, addDays, dayStart, isoDay, fmtDate,
  toast, errMsg, withBusy, downloadFile, toCSV
} from './ui.js';

const REPORTS = {
  factory: [
    { key: 'sales', label: 'المبيعات والربح', period: true },
    { key: 'materials', label: 'حركة الخامات', period: true },
    { key: 'costs', label: 'تكلفة المنتجات' },
    { key: 'stock', label: 'المخزون وقيمته' }
  ],
  store: [
    { key: 'sales', label: 'المبيعات', period: true },
    { key: 'stock', label: 'مخزون المنتجات' }
  ]
};

const today = () => isoDay(new Date());
const monthStart = () => { const d = new Date(); return isoDay(new Date(d.getFullYear(), d.getMonth(), 1)); };
const st = { report: null, from: monthStart(), to: today() };

const card = (k, v, s = '', cls = '') => html`<div class="stat ${cls}"><span class="k">${k}</span><span class="v">${v}</span>${s ? html`<span class="s">${s}</span>` : ''}</div>`;
const bigMoney = n => html`${qty(Math.round(n))}<small> ج</small>`;
const profitSpan = n => html`<span class="${n >= 0 ? 'profit-pos' : 'profit-neg'}">${money(n)}</span>`;
const margin = (profit, rev) => rev > 0 ? pct(profit / rev * 100) : '—';
const section = (title, body, extra = '') => html`<section class="panel">
  <div class="panel-head"><h2>${title}</h2>${extra}</div><div class="panel-body flush">${body}</div></section>`;

/* ---------- المبيعات (والربح للمصنع) ---------- */
async function salesReport(range) {
  const f = ctx.role === 'factory';
  const rows = await api.allMovements({ types: ['sale'], from: range.from, to: range.to, withCost: f });
  const byProd = new Map();
  const byDay = new Map();
  const add = (map, key, base, s) => {
    const g = map.get(key) || { ...base, qty: 0, rev: 0, cost: 0, n: 0 };
    g.qty += +s.quantity;
    g.rev += s.quantity * (s.unit_price || 0);
    g.cost += f ? s.quantity * (costOf(s) || 0) : 0;
    g.n += 1;
    map.set(key, g);
  };
  for (const s of rows) {
    add(byProd, s.product_id, { name: s.agro_products?.name || '—' }, s);
    add(byDay, isoDay(new Date(s.created_at)), { day: isoDay(new Date(s.created_at)) }, s);
  }
  const prods = [...byProd.values()].sort((a, b) => b.rev - a.rev);
  const days = [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
  const tRev = sum(prods, p => p.rev), tCost = sum(prods, p => p.cost), tQty = sum(prods, p => p.qty);
  const tProfit = tRev - tCost;

  return {
    cards: [
      card('إجمالي المبيعات', bigMoney(tRev), `${rows.length} عملية بيع`),
      card('العبوات المباعة', qty(tQty)),
      f && card('تكلفة المباع', bigMoney(tCost)),
      f && card('الربح التقديري', bigMoney(tProfit), `هامش ${margin(tProfit, tRev)}`, tProfit < 0 ? 'alert' : '')
    ],
    note: f ? 'الربح تقديري: تكلفة كل عبوة محسوبة من التركيبة وأسعار الخامات وقت تسجيل البيع.' : '',
    sections: [
      section('المبيعات حسب المنتج', table([
        { label: 'المنتج', cls: 'title-cell', cell: p => p.name },
        { label: 'الكمية', cls: 'num', cell: p => html`${qty(p.qty)} عبوة` },
        { label: 'المبيعات', cls: 'num', cell: p => money(p.rev) },
        f && { label: 'التكلفة', cls: 'num', cell: p => money(p.cost) },
        f && { label: 'الربح', cls: 'num', cell: p => profitSpan(p.rev - p.cost) },
        f && { label: 'الهامش', cls: 'num', cell: p => margin(p.rev - p.cost, p.rev) }
      ], prods, {
        empty: 'لا توجد مبيعات في هذه الفترة.',
        foot: [
          { value: 'الإجمالي', cls: 'strong' },
          { value: html`${qty(tQty)} عبوة`, cls: 'num' },
          { value: money(tRev), cls: 'num' },
          f && { value: money(tCost), cls: 'num' },
          f && { value: profitSpan(tProfit), cls: 'num' },
          f && { value: margin(tProfit, tRev), cls: 'num' }
        ].filter(Boolean)
      })),
      days.length > 1 ? section('المبيعات حسب اليوم', table([
        { label: 'اليوم', cls: 'num', cell: d => fmtDate(dayStart(d.day)) },
        { label: 'عدد العمليات', cls: 'num', cell: d => d.n },
        { label: 'الكمية', cls: 'num', cell: d => html`${qty(d.qty)} عبوة` },
        { label: 'المبيعات', cls: 'num', cell: d => money(d.rev) },
        f && { label: 'الربح', cls: 'num', cell: d => profitSpan(d.rev - d.cost) }
      ], days)) : ''
    ],
    csv: {
      name: 'sales',
      headers: ['المنتج', 'الكمية', 'المبيعات', ...(f ? ['التكلفة', 'الربح'] : [])],
      rows: prods.map(p => [p.name, round(p.qty, 3), round(p.rev, 2), ...(f ? [round(p.cost, 2), round(p.rev - p.cost, 2)] : [])])
    }
  };
}

/* ---------- حركة الخامات ---------- */
async function materialsReport(range) {
  const [mats, rows] = await Promise.all([
    api.materials(),
    api.allMovements({ types: ['purchase', 'issue', 'adjust_material'], from: range.from, to: range.to, withCost: true })
  ]);
  const g = new Map(mats.map(m => [m.id, { m, bought: 0, boughtVal: 0, prod: 0, prodVal: 0, manual: 0, manualVal: 0, adj: 0 }]));
  for (const r of rows) {
    const x = g.get(r.material_id);
    if (!x) continue;
    const q = +r.quantity;
    if (r.type === 'purchase') { x.bought += q; x.boughtVal += q * (r.unit_price || 0); }
    else if (r.type === 'issue') {
      const v = q * (costOf(r) || 0);
      if (r.ref_movement_id) { x.prod += q; x.prodVal += v; } else { x.manual += q; x.manualVal += v; }
    } else x.adj += q;
  }
  const list = [...g.values()].filter(x => !x.m.archived_at || x.bought || x.prod || x.manual || x.adj);
  const u = x => unitOf(x.m.unit).name;
  const q = (n, x) => n ? html`${qty(n)} ${u(x)}` : '—';
  const tBought = sum(list, x => x.boughtVal), tProd = sum(list, x => x.prodVal), tManual = sum(list, x => x.manualVal);

  return {
    cards: [
      card('قيمة المشتريات', bigMoney(tBought)),
      card('خامات استُهلكت في الإنتاج', bigMoney(tProd)),
      card('صرف يدوي (هالك وغيره)', bigMoney(tManual), '', tManual > 0 ? 'alert' : '')
    ],
    note: 'قيمة المستهلك محسوبة بسعر الخامة وقت الصرف.',
    sections: [
      section('حركة كل خامة خلال الفترة', table([
        { label: 'الخامة', cls: 'title-cell', cell: x => x.m.name },
        { label: 'مشتريات', cls: 'num', cell: x => q(x.bought, x) },
        { label: 'قيمة المشتريات', cls: 'num', cell: x => x.bought ? money(x.boughtVal) : '—' },
        { label: 'مستهلك في الإنتاج', cls: 'num', cell: x => q(x.prod, x) },
        { label: 'صرف يدوي', cls: 'num', cell: x => q(x.manual, x) },
        { label: 'تسويات جرد', cls: 'num', cell: x => x.adj ? html`<span dir="ltr">${x.adj > 0 ? '+' : ''}${qty(x.adj)}</span> ${u(x)}` : '—' },
        { label: 'الرصيد الحالي', cls: 'num', cell: x => html`<strong>${qty(x.m.balance_kg)} ${u(x)}</strong>` }
      ], list, {
        empty: 'لا توجد خامات.',
        foot: [
          { value: 'الإجمالي', cls: 'strong', span: 2 },
          { value: money(tBought), cls: 'num' },
          { value: money(tProd), cls: 'num' },
          { value: money(tManual), cls: 'num' },
          { value: '', span: 2 }
        ]
      }))
    ],
    csv: {
      name: 'materials',
      headers: ['الخامة', 'الوحدة', 'مشتريات', 'قيمة المشتريات', 'مستهلك في الإنتاج', 'صرف يدوي', 'تسويات', 'الرصيد الحالي'],
      rows: list.map(x => [x.m.name, u(x), round(x.bought, 3), round(x.boughtVal, 2), round(x.prod, 3), round(x.manual, 3), round(x.adj, 3), +x.m.balance_kg])
    }
  };
}

/* ---------- تكلفة المنتجات (كارت التكلفة) ---------- */
async function costsReport() {
  const [costs, lines] = await Promise.all([
    api.productCosts(),
    run(sb.from('agro_recipe').select('product_id,quantity_kg,agro_materials(name,unit,price_per_kg)').order('id'))
  ]);
  const prods = costs.filter(p => !p.archived_at);
  const byProd = new Map();
  for (const l of lines) (byProd.get(l.product_id) || byProd.set(l.product_id, []).get(l.product_id)).push(l);
  const losing = prods.filter(p => +p.profit < 0).length;

  return {
    cards: [
      card('عدد المنتجات', prods.length),
      card('منتجات بدون تركيبة', prods.filter(p => !p.recipe_lines).length),
      card('منتجات تُباع بخسارة', losing, '', losing ? 'alert' : '')
    ],
    note: 'التكلفة محسوبة من آخر سعر شراء لكل خامة.',
    sections: [
      section('ملخص التكلفة والربح', table([
        { label: 'المنتج', cls: 'title-cell', cell: p => p.name },
        { label: 'خامات التركيبة', cls: 'num', cell: p => p.recipe_lines || '—' },
        { label: 'التكلفة', cls: 'num', cell: p => money(p.cost) },
        { label: 'سعر البيع', cls: 'num', cell: p => money(p.sale_price) },
        { label: 'الربح', cls: 'num', cell: p => profitSpan(+p.profit) },
        { label: 'الهامش', cls: 'num', cell: p => margin(+p.profit, +p.sale_price) }
      ], prods, { empty: 'لا توجد منتجات.' })),
      ...prods.filter(p => byProd.has(p.id)).map(p => section(html`كارت تكلفة: ${p.name}`, table([
        { label: 'الخامة', cls: 'title-cell', cell: l => l.agro_materials.name },
        {
          label: 'الكمية في العبوة', cls: 'num', cell: l => {
            const u = unitOf(l.agro_materials.unit);
            return html`${qty(round(l.quantity_kg * u.factor, 3))} ${u.small}`;
          }
        },
        { label: 'سعر الوحدة', cls: 'num', cell: l => html`${money(l.agro_materials.price_per_kg)} / ${unitOf(l.agro_materials.unit).name}` },
        { label: 'التكلفة', cls: 'num', cell: l => money(l.quantity_kg * l.agro_materials.price_per_kg) },
        { label: 'النسبة', cls: 'num muted', cell: l => +p.cost > 0 ? pct(l.quantity_kg * l.agro_materials.price_per_kg / p.cost * 100) : '—' }
      ], byProd.get(p.id), {
        foot: [{ value: 'تكلفة العبوة', cls: 'strong', span: 3 }, { value: money(p.cost), cls: 'num strong' }, { value: '' }]
      })))
    ],
    csv: {
      name: 'costs',
      headers: ['المنتج', 'التكلفة', 'سعر البيع', 'الربح'],
      rows: prods.map(p => [p.name, +p.cost, +p.sale_price, +p.profit])
    }
  };
}

/* ---------- المخزون ---------- */
async function stockReport() {
  if (ctx.role !== 'factory') {
    const stock = (await api.productStock()).filter(p => !p.archived_at);
    const total = sum(stock, p => p.balance * p.sale_price);
    return {
      cards: [
        card('عدد المنتجات', stock.length),
        card('إجمالي العبوات', qty(sum(stock, p => p.balance))),
        card('قيمة المخزون بسعر البيع', bigMoney(total))
      ],
      sections: [section('مخزون المنتجات', table([
        { label: 'المنتج', cls: 'title-cell', cell: p => p.name },
        { label: 'الرصيد', cls: 'num', cell: p => html`${qty(p.balance)} عبوة` },
        { label: 'سعر البيع', cls: 'num', cell: p => money(p.sale_price) },
        { label: 'القيمة', cls: 'num', cell: p => money(p.balance * p.sale_price) },
        { label: 'الحالة', cell: p => html`<span class="pill ${isLow(p.balance, p.low_stock) ? 'low' : 'ok'}">${isLow(p.balance, p.low_stock) ? 'منخفض' : 'متاح'}</span>` }
      ], stock, {
        empty: 'لا توجد منتجات.',
        foot: [{ value: 'الإجمالي', cls: 'strong', span: 3 }, { value: money(total), cls: 'num strong' }, { value: '' }]
      }))],
      csv: {
        name: 'stock',
        headers: ['المنتج', 'الرصيد', 'سعر البيع', 'القيمة'],
        rows: stock.map(p => [p.name, +p.balance, +p.sale_price, round(p.balance * p.sale_price, 2)])
      }
    };
  }
  const [matsAll, costs, stock] = await Promise.all([api.materials(), api.productCosts(), api.productStock()]);
  const mats = matsAll.filter(m => !m.archived_at);
  const cost = new Map(costs.map(c => [c.id, +c.cost]));
  const prods = stock.filter(p => !p.archived_at);
  const vMats = sum(mats, m => m.balance_kg * m.price_per_kg);
  const vCost = sum(prods, p => p.balance * (cost.get(p.id) || 0));
  const vSale = sum(prods, p => p.balance * p.sale_price);
  return {
    cards: [
      card('قيمة مخزون الخامات', bigMoney(vMats), `${mats.length} خامة`),
      card('منتجات المحل بالتكلفة', bigMoney(vCost)),
      card('منتجات المحل بسعر البيع', bigMoney(vSale))
    ],
    sections: [
      section('مخزون الخامات', table([
        { label: 'الخامة', cls: 'title-cell', cell: m => m.name },
        { label: 'الرصيد', cls: 'num', cell: m => html`${qty(m.balance_kg)} ${unitOf(m.unit).name}` },
        { label: 'سعر الوحدة', cls: 'num', cell: m => money(m.price_per_kg) },
        { label: 'القيمة', cls: 'num', cell: m => money(m.balance_kg * m.price_per_kg) },
        { label: 'الحالة', cell: m => html`<span class="pill ${isLow(m.balance_kg, m.low_stock) ? 'low' : 'ok'}">${isLow(m.balance_kg, m.low_stock) ? 'تحت الحد' : 'متاح'}</span>` }
      ], mats, {
        empty: 'لا توجد خامات.',
        foot: [{ value: 'الإجمالي', cls: 'strong', span: 3 }, { value: money(vMats), cls: 'num strong' }, { value: '' }]
      })),
      section('مخزون المنتجات بالمحل', table([
        { label: 'المنتج', cls: 'title-cell', cell: p => p.name },
        { label: 'الرصيد', cls: 'num', cell: p => html`${qty(p.balance)} عبوة` },
        { label: 'تكلفة العبوة', cls: 'num', cell: p => money(cost.get(p.id) || 0) },
        { label: 'القيمة بالتكلفة', cls: 'num', cell: p => money(p.balance * (cost.get(p.id) || 0)) },
        { label: 'القيمة بسعر البيع', cls: 'num', cell: p => money(p.balance * p.sale_price) }
      ], prods, {
        empty: 'لا توجد منتجات.',
        foot: [{ value: 'الإجمالي', cls: 'strong', span: 3 }, { value: money(vCost), cls: 'num strong' }, { value: money(vSale), cls: 'num strong' }]
      }))
    ],
    csv: {
      name: 'stock',
      headers: ['النوع', 'الصنف', 'الوحدة', 'الرصيد', 'سعر/تكلفة الوحدة', 'القيمة'],
      rows: [
        ...mats.map(m => ['خامة', m.name, unitOf(m.unit).name, +m.balance_kg, +m.price_per_kg, round(m.balance_kg * m.price_per_kg, 2)]),
        ...prods.map(p => ['منتج', p.name, 'عبوة', +p.balance, cost.get(p.id) || 0, round(p.balance * (cost.get(p.id) || 0), 2)])
      ]
    }
  };
}

const BUILDERS = { sales: salesReport, materials: materialsReport, costs: costsReport, stock: stockReport };

/* ---------- نسخة احتياطية (المصنع) ---------- */
async function backup(btn) {
  await withBusy(btn, async () => {
    try {
      const all = async (tableName, order = 'id') => {
        const out = [];
        for (let o = 0; o < 200000; o += 1000) {
          const part = await run(sb.from(tableName).select('*').order(order).range(o, o + 999));
          out.push(...part);
          if (part.length < 1000) break;
        }
        return out;
      };
      const [materials, products, recipe, movements, movement_costs] = await Promise.all([
        all('agro_materials'), all('agro_products'), all('agro_recipe'), all('agro_movements'), all('agro_movement_costs', 'movement_id')
      ]);
      downloadFile(`agro-jump-backup-${today()}.json`, JSON.stringify({
        app: 'agro-jump', version: 2, exported_at: new Date().toISOString(),
        materials, products, recipe, movements, movement_costs
      }, null, 2), 'application/json');
      toast('تم تنزيل النسخة الاحتياطية.');
    } catch (e) {
      console.error(e);
      toast(errMsg(e, 'تعذّر تجهيز النسخة الاحتياطية.'), true);
    }
  }, 'جاري التجهيز…');
}

/* ---------- الصفحة ---------- */
export async function reports(page) {
  const list = REPORTS[ctx.role] || [];
  if (page.opts.report) st.report = page.opts.report;
  const cur = list.find(r => r.key === st.report) || list[0];
  st.report = cur.key;
  if (st.from > st.to) [st.from, st.to] = [st.to, st.from];
  const range = { from: dayStart(st.from), to: addDays(dayStart(st.to), 1) };
  const rep = await BUILDERS[cur.key](range);
  const periodText = cur.period
    ? (st.from === st.to ? fmtDate(dayStart(st.from)) : `من ${fmtDate(dayStart(st.from))} إلى ${fmtDate(dayStart(st.to))}`)
    : `حتى ${fmtDate(new Date())}`;
  const setPeriod = (from, to) => { st.from = from; st.to = to; reload(); };

  mount(page, html`
    <div class="page-head with-actions">
      <div><h1>التقارير</h1><p class="no-print">اختر التقرير والفترة، ثم اطبع أو صدّر لـ Excel.</p></div>
      <div class="head-actions no-print">
        <button type="button" class="btn btn-ghost" data-act="csv">${icon('down')} تصدير Excel</button>
        <button type="button" class="btn btn-ghost" data-act="print">${icon('print')} طباعة</button>
        ${ctx.role === 'factory' ? html`<button type="button" class="btn btn-ghost" data-act="backup">${icon('box')} نسخة احتياطية</button>` : ''}
      </div>
    </div>
    <div class="tabs no-print" role="tablist">
      ${list.map(r => html`<button type="button" role="tab" aria-selected="${r.key === cur.key}" class="tab ${r.key === cur.key ? 'active' : ''}"
        data-act="tab" data-report="${r.key}">${r.label}</button>`)}
    </div>
    ${cur.period ? html`<section class="panel no-print"><div class="panel-body filters">
      <div class="field"><label for="r_from">من تاريخ</label><input type="date" id="r_from" value="${st.from}" max="${today()}"></div>
      <div class="field"><label for="r_to">إلى تاريخ</label><input type="date" id="r_to" value="${st.to}"></div>
      <div class="quick">
        <button type="button" class="btn-sm btn-ghost" data-act="period" data-p="today">اليوم</button>
        <button type="button" class="btn-sm btn-ghost" data-act="period" data-p="week">آخر 7 أيام</button>
        <button type="button" class="btn-sm btn-ghost" data-act="period" data-p="month">هذا الشهر</button>
        <button type="button" class="btn-sm btn-ghost" data-act="period" data-p="year">هذه السنة</button>
      </div>
    </div></section>` : ''}
    <div class="report-title"><strong>${cur.label}</strong><span class="muted">${periodText}</span></div>
    <div class="cards">${rep.cards.filter(Boolean)}</div>
    ${rep.sections}
    ${rep.note ? html`<p class="report-note muted small">${rep.note}</p>` : ''}
  `, {
    change(e) {
      if (!e.target.value) return;
      if (e.target.id === 'r_from') setPeriod(e.target.value, st.to);
      else if (e.target.id === 'r_to') setPeriod(st.from, e.target.value);
    },
    click(act, id, btn) {
      if (act === 'tab') go('reports', { report: btn.dataset.report }, { silent: true });
      else if (act === 'print') window.print();
      else if (act === 'backup') backup(btn);
      else if (act === 'csv') {
        downloadFile(`agro-jump-${rep.csv.name}-${cur.period ? `${st.from}_${st.to}` : today()}.csv`,
          toCSV(rep.csv.headers, rep.csv.rows), 'text/csv;charset=utf-8');
      } else if (act === 'period') {
        const now = new Date();
        const p = btn.dataset.p;
        if (p === 'today') setPeriod(today(), today());
        else if (p === 'week') setPeriod(isoDay(addDays(now, -6)), today());
        else if (p === 'month') setPeriod(monthStart(), today());
        else if (p === 'year') setPeriod(isoDay(new Date(now.getFullYear(), 0, 1)), today());
      }
    }
  });
}
