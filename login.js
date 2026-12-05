// صفحة الدخول: اختيار (المصنع / المحل) ثم كلمة المرور
import { sb, LOGIN_EMAILS, ROLE_LABELS, getSessionRole } from './auth.js';

const el = id => document.getElementById(id);
const step1 = el('step1'), step2 = el('step2'), err = el('err'), pass = el('p'), btn = el('goBtn'), toggle = el('toggleShow');
let role = null;

// لو فيه جلسة قائمة ادخل مباشرة (بدون تعطيل الصفحة لو الشبكة بطيئة)
getSessionRole().then(info => { if (info?.role) location.replace('app.html'); }).catch(() => {});

function showErr(msg) {
  err.textContent = msg || '';
  err.hidden = !msg;
}

function setPassVisible(visible) {
  pass.type = visible ? 'text' : 'password';
  toggle.textContent = visible ? 'إخفاء' : 'إظهار';
  toggle.setAttribute('aria-pressed', String(visible));
}

function pick(r) {
  if (!LOGIN_EMAILS[r]) return;
  role = r;
  el('whoLabel').textContent = ROLE_LABELS[r];
  el('u').value = LOGIN_EMAILS[r];
  showErr('');
  step1.hidden = true;
  step2.hidden = false;
  pass.focus();
}

function back() {
  role = null;
  pass.value = '';
  setPassVisible(false);
  showErr('');
  step2.hidden = true;
  step1.hidden = false;
  step1.querySelector('.role-card')?.focus();
}

document.querySelectorAll('.role-card').forEach(c => c.addEventListener('click', () => pick(c.dataset.role)));
el('changeBtn').addEventListener('click', back);
toggle.addEventListener('click', () => setPassVisible(pass.type === 'password'));

step2.addEventListener('submit', async e => {
  e.preventDefault();
  if (btn.disabled) return;
  const password = pass.value;
  if (!role) { back(); return; }
  if (!password) { showErr('اكتب كلمة المرور.'); pass.focus(); return; }
  showErr('');
  btn.disabled = true;
  btn.textContent = 'جاري التحقق…';
  try {
    const { error } = await sb.auth.signInWithPassword({ email: LOGIN_EMAILS[role], password });
    if (error) {
      if (error.status === 429) showErr('محاولات كثيرة — انتظر دقيقة ثم حاول مرة أخرى.');
      else if (error.status === 400) showErr('كلمة المرور غير صحيحة.');
      else if (!error.status || error.name === 'AuthRetryableFetchError') showErr('تعذّر الاتصال — تأكد من الإنترنت وحاول مرة أخرى.');
      else showErr('تعذّر الدخول. حاول مرة أخرى.');
      pass.select();
      return;
    }
    const info = await getSessionRole();
    if (info?.role !== role) {
      await sb.auth.signOut({ scope: 'local' });
      showErr('هذا الحساب غير مصرح له بالدخول.');
      return;
    }
    pass.value = '';
    location.replace('app.html');
  } catch (ex) {
    console.error(ex);
    showErr('تعذّر الاتصال — تأكد من الإنترنت وحاول مرة أخرى.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'دخول';
  }
});
