// الاتصال بـ Supabase والتحقق من الجلسة والدور
// الإصدار مثبّت عمدًا: أي تحديث للمكتبة يتم بتغيير الرقم هنا بعد التجربة.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storageKey: 'agro-jump-auth-v1', persistSession: true, autoRefreshToken: true }
});

// بريد الدخول لكل نوع حساب — المستخدم يكتب كلمة المرور فقط.
// الصلاحيات الفعلية لا تُحدَّد هنا: تُقرأ من جدول agro_user_roles وتُطبَّق بـ RLS في القاعدة.
export const LOGIN_EMAILS = Object.freeze({
  factory: 'factory@agro-jump.local',
  store: 'store@agro-jump.local'
});
export const ROLE_LABELS = Object.freeze({ factory: 'المصنع', store: 'المحل' });

/**
 * يرجّع { user, role } للجلسة الحالية، أو null لو لا توجد جلسة.
 * role = null لو الحساب غير مسجَّل في agro_user_roles. يرمي خطأ لو تعذّر الاتصال.
 */
export async function getSessionRole() {
  const { data, error } = await sb.auth.getSession();
  if (error) throw error;
  const session = data?.session;
  if (!session) return null;
  const res = await sb.from('agro_user_roles').select('role').maybeSingle();
  if (res.error) throw res.error;
  return { user: session.user, role: res.data?.role ?? null };
}
