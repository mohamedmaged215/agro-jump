// نقطة تشغيل التطبيق: التحقق من الجلسة، القائمة، التنقل، وإجراءات الحساب
import { sb, getSessionRole, ROLE_LABELS } from './auth.js';
import { ctx, registerPages, go, reload, hasPage, currentPage, view } from './core.js';
import { $, $$, html, icon, toast, errMsg, formDialog, openModal, closeModals, hasOpenModal, validationError } from './ui.js';
import { PAGES } from './pages.js';
import { reports } from './reports.js';

const NAV = {
  factory: [
    { key: 'dashboard', label: 'لوحة المتابعة', short: 'الرئيسية', icon: 'dash', primary: true },
    { sec: 'المخزون' },
    { key: 'materials', label: 'الخامات', icon: 'mat', primary: true },
    { key: 'products', label: 'المنتجات والتركيبة', short: 'المنتجات', icon: 'box' },
    { sec: 'العمليات' },
    { key: 'purchase', label: 'شراء خامات', short: 'شراء', icon: 'buy', primary: true },
    { key: 'production', label: 'تسجيل إنتاج', short: 'إنتاج', icon: 'prod', primary: true },
    { key: 'issue', label: 'صرف خامات', icon: 'issue' },
    { sec: 'المتابعة' },
    { key: 'movements', label: 'كل الحركات', icon: 'move' },
    { key: 'reports', label: 'التقارير', icon: 'rep' }
  ],
  store: [
    { key: 'store_products', label: 'مخزون المنتجات', short: 'المخزون', icon: 'store', primary: true },
    { key: 'sale', label: 'تسجيل بيع', short: 'بيع', icon: 'sale', primary: true },
    { key: 'movements', label: 'كل الحركات', short: 'الحركات', icon: 'move', primary: true },
    { key: 'reports', label: 'التقارير', icon: 'rep', primary: true }
  ]
};

const toLogin = () => location.replace('index.html');

function bootMessage({ title, text, button, onClick }) {
  view.innerHTML = html`<div class="state error">${icon('alert')}<h2>${title}</h2><p>${text}</p>
    <button type="button" class="btn btn-green" id="bootBtn">${button}</button></div>`;
  $('#bootBtn').addEventListener('click', onClick);
}

async function logout() {
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { console.error(e); }
  toLogin();
}

async function changePassword() {
  const done = await formDialog({
    title: 'تغيير كلمة المرور',
    intro: `حساب ${ROLE_LABELS[ctx.role]} — اختر كلمة مرور لا تقل عن 12 حرفًا ولا تستخدمها في مكان آخر.`,
    fields: [
      { name: 'current', label: 'كلمة المرور الحالية', type: 'password', required: true, autocomplete: 'current-password' },
      { name: 'next', label: 'كلمة المرور الجديدة', type: 'password', required: true, autocomplete: 'new-password' },
      { name: 'again', label: 'تأكيد كلمة المرور الجديدة', type: 'password', required: true, autocomplete: 'new-password' }
    ],
    submitText: 'تغيير كلمة المرور',
    async onSubmit(v) {
      if (v.next.length < 12) throw validationError('كلمة المرور الجديدة يجب ألا تقل عن 12 حرفًا.');
      if (v.next !== v.again) throw validationError('كلمتا المرور الجديدتان غير متطابقتين.');
      if (v.next === v.current) throw validationError('كلمة المرور الجديدة يجب أن تختلف عن الحالية.');
      const check = await sb.auth.signInWithPassword({ email: ctx.user.email, password: v.current });
      if (check.error) {
        throw validationError(check.error.status === 400 ? 'كلمة المرور الحالية غير صحيحة.'
          : check.error.status === 429 ? 'محاولات كثيرة — انتظر دقيقة ثم حاول مرة أخرى.'
            : 'تعذّر التحقق من كلمة المرور الحالية — تأكد من الإنترنت وحاول مرة أخرى.');
      }
      const upd = await sb.auth.updateUser({ password: v.next });
      if (upd.error) {
        const code = upd.error.code || '';
        throw validationError(code === 'weak_password' ? 'كلمة المرور ضعيفة أو شائعة — اختر كلمة أقوى.'
          : code === 'same_password' ? 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.'
            : 'تعذّر تغيير كلمة المرور — حاول مرة أخرى.');
      }
      return true;
    }
  });
  if (done !== undefined) toast('تم تغيير كلمة المرور.');
}

function renderNav(role) {
  const items = NAV[role];
  const pages = items.filter(i => i.key);
  $('#nav').innerHTML = html`${items.map(i => i.sec
    ? html`<div class="nav-sec">${i.sec}</div>`
    : html`<a class="nav-item" href="#${i.key}" data-page="${i.key}">${icon(i.icon)}<span>${i.label}</span></a>`)}`;
  const primary = pages.filter(i => i.primary);
  const rest = pages.filter(i => !i.primary);
  $('#tabbar').innerHTML = html`${primary.map(i =>
    html`<a class="tab-item" href="#${i.key}" data-page="${i.key}">${icon(i.icon)}<span>${i.short || i.label}</span></a>`)}
    <button type="button" class="tab-item" id="moreBtn" aria-haspopup="dialog">${icon('more')}<span>المزيد</span></button>`;

  $('#moreBtn').addEventListener('click', () => {
    const m = openModal({
      title: 'المزيد', size: 'sm',
      content: html`<div class="sheet-list">
        ${rest.map(i => html`<button type="button" class="sheet-item" data-go="${i.key}">${icon(i.icon)}<span>${i.label}</span></button>`)}
        <button type="button" class="sheet-item" data-do="password">${icon('key')}<span>تغيير كلمة المرور</span></button>
        <button type="button" class="sheet-item danger" data-do="logout">${icon('out')}<span>تسجيل الخروج</span></button>
      </div>`
    });
    m.body.addEventListener('click', e => {
      const b = e.target.closest('.sheet-item');
      if (!b) return;
      m.close();
      if (b.dataset.go) go(b.dataset.go);
      else if (b.dataset.do === 'password') changePassword();
      else if (b.dataset.do === 'logout') logout();
    });
  });

  // روابط التنقل: الضغط على الصفحة الحالية يعيد تحميل بياناتها
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-page]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(a.dataset.page);
  });
}

function onNavigate(key) {
  const role = ctx.role;
  const item = NAV[role].find(i => i.key === key);
  $$('[data-page]').forEach(a => {
    const on = a.dataset.page === key;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const more = $('#moreBtn');
  if (more) more.classList.toggle('active', !!item && !item.primary);
  document.title = item ? `${item.label} — Agro Jump` : 'Agro Jump';
}

async function boot() {
  let info;
  try { info = await getSessionRole(); }
  catch (e) {
    console.error(e);
    if (String(e?.code || '').startsWith('PGRST3')) { await logout(); return; }   // جلسة منتهية أو غير صالحة
    bootMessage({
      title: 'تعذّر الاتصال', text: errMsg(e, 'تعذّر الاتصال بالخادم — تأكد من الإنترنت وحاول مرة أخرى.'),
      button: 'إعادة المحاولة', onClick: () => location.reload()
    });
    return;
  }
  if (!info) { toLogin(); return; }
  if (!NAV[info.role]) {
    bootMessage({
      title: 'هذا الحساب غير مصرح له', text: 'الحساب المسجَّل ليس له صلاحية على Agro Jump.',
      button: 'تسجيل الخروج', onClick: logout
    });
    return;
  }

  ctx.role = info.role;
  ctx.user = info.user;
  document.body.dataset.role = info.role;

  const badge = $('#roleBadge');
  badge.textContent = ROLE_LABELS[info.role];
  badge.classList.toggle('store', info.role === 'store');
  badge.hidden = false;
  $('#passBtn').hidden = false;
  $('#logoutBtn').hidden = false;
  $('#passBtn').addEventListener('click', changePassword);
  $('#logoutBtn').addEventListener('click', logout);

  const allPages = { ...PAGES, reports };
  const mine = {};
  NAV[info.role].forEach(i => { if (i.key && allPages[i.key]) mine[i.key] = allPages[i.key]; });
  registerPages(mine, onNavigate);
  renderNav(info.role);

  sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') toLogin(); });

  // زر الرجوع في المتصفح/الموبايل يتنقل بين الصفحات
  window.addEventListener('popstate', () => {
    closeModals();
    go(location.hash.slice(1), {}, { history: 'none' });
  });

  // عند العودة للتطبيق بعد غياب: حدّث صفحات العرض (لا نلمس صفحة فيها نموذج إدخال)
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 60000 && currentPage() && !hasOpenModal() && !view.querySelector('form')) reload();
  });

  window.addEventListener('beforeprint', () => {
    const d = $('#printDate');
    if (d) d.textContent = new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
  });

  const start = location.hash.slice(1);
  go(hasPage(start) ? start : Object.keys(mine)[0], {}, { history: 'replace' });
}

boot();
