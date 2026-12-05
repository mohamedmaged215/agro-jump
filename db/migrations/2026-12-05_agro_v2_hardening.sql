-- Agro Jump — ترحيل v2 (2026-12-05): أدوار، قيود، حُرّاس مخزون، إلغاء بدل الحذف، لقطات تكلفة.
-- طُبّق على Supabase باسم agro_v2_hardening. للمرجع فقط — لا يُعاد تشغيله.

-- 0) تنظيف مخلفات نظام الدخول القديم (استُبدل بـ Supabase Auth ولا يستخدمه أي كود)
drop function if exists public.agro_login(text, text);
drop function if exists public.agro_change_password(text, text, text);
drop function if exists public.agro_admin_reset_password(text, text);
drop table if exists public.agro_users;

-- 1) السياسات القديمة المربوطة بمعرّفات حسابات ثابتة
drop policy if exists agro_factory_materials_delete on public.agro_materials;
drop policy if exists agro_factory_materials_insert on public.agro_materials;
drop policy if exists agro_factory_materials_select on public.agro_materials;
drop policy if exists agro_factory_materials_update on public.agro_materials;
drop policy if exists agro_factory_movements_delete on public.agro_movements;
drop policy if exists agro_factory_movements_insert on public.agro_movements;
drop policy if exists agro_factory_movements_read   on public.agro_movements;
drop policy if exists agro_store_movements_delete   on public.agro_movements;
drop policy if exists agro_store_movements_insert   on public.agro_movements;
drop policy if exists agro_store_movements_read     on public.agro_movements;
drop policy if exists agro_factory_products_delete  on public.agro_products;
drop policy if exists agro_factory_products_insert  on public.agro_products;
drop policy if exists agro_factory_products_select  on public.agro_products;
drop policy if exists agro_factory_products_update  on public.agro_products;
drop policy if exists agro_store_products_read      on public.agro_products;
drop policy if exists agro_factory_recipe_delete    on public.agro_recipe;
drop policy if exists agro_factory_recipe_insert    on public.agro_recipe;
drop policy if exists agro_factory_recipe_select    on public.agro_recipe;
drop policy if exists agro_factory_recipe_update    on public.agro_recipe;

-- 2) العروض تُعاد بناؤها بعد تعديل الأعمدة
drop view if exists public.agro_material_stock;
drop view if exists public.agro_product_stock;
drop view if exists public.agro_product_cost;

-- 3) أعمدة وقيود جديدة
alter table public.agro_materials
  alter column price_per_kg type numeric(14,4),
  add column archived_at timestamptz,
  add constraint agro_materials_unit_chk  check (unit in ('kg','l','pc')),
  add constraint agro_materials_price_chk check (price_per_kg >= 0),
  add constraint agro_materials_low_chk   check (low_stock >= 0),
  add constraint agro_materials_name_chk  check (length(btrim(name)) between 1 and 120);

alter table public.agro_products
  add column archived_at timestamptz,
  add constraint agro_products_price_chk check (sale_price >= 0),
  add constraint agro_products_low_chk   check (low_stock >= 0),
  add constraint agro_products_name_chk  check (length(btrim(name)) between 1 and 120);

alter table public.agro_recipe
  add constraint agro_recipe_qty_chk check (quantity_kg > 0);

alter table public.agro_movements
  alter column unit_price type numeric(14,4),
  add column created_by uuid,
  add column voided_at timestamptz,
  add column voided_by uuid,
  add column ref_movement_id bigint references public.agro_movements(id) on delete cascade,
  add column prev_unit_price numeric(14,4),
  add constraint agro_movements_item_chk check (
    (type in ('purchase','issue','adjust_material') and material_id is not null and product_id is null) or
    (type in ('production','sale','adjust_product') and product_id is not null and material_id is null)),
  add constraint agro_movements_qty_chk check (
    quantity <> 0 and (quantity > 0 or type in ('adjust_material','adjust_product'))),
  add constraint agro_movements_price_chk check (unit_price is null or unit_price >= 0),
  add constraint agro_movements_note_chk  check (note is null or length(note) <= 500);

-- ---------------------------------------------------------------------
-- فهارس
-- ---------------------------------------------------------------------
create unique index agro_materials_name_uq on public.agro_materials (lower(btrim(name))) where archived_at is null;
create unique index agro_products_name_uq  on public.agro_products  (lower(btrim(name))) where archived_at is null;
create index agro_movements_created_idx on public.agro_movements (created_at desc, id desc);
create index agro_movements_ref_idx     on public.agro_movements (ref_movement_id) where ref_movement_id is not null;

-- ---------------------------------------------------------------------
-- الأدوار: ربط حساب Supabase Auth بدور (مصنع / محل) بدل المعرّفات الثابتة في الكود
-- لإضافة مستخدم: أنشئه من Authentication ثم أضف صفًا هنا.
-- ---------------------------------------------------------------------
create table public.agro_user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('factory','store')),
  created_at timestamptz not null default now()
);
alter table public.agro_user_roles enable row level security;

insert into public.agro_user_roles (user_id, role) values
  ('357b35ef-2f5f-4259-97c8-92f90787d00a', 'factory'),
  ('8dbeb8bc-4b38-420a-ab79-151478005ca7', 'store');

create policy agro_roles_select_own on public.agro_user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create function public.agro_role() returns text
language sql stable security invoker set search_path = '' as $$
  select r.role from public.agro_user_roles r where r.user_id = (select auth.uid())
$$;

-- ---------------------------------------------------------------------
-- لقطة التكلفة وقت الحركة (للمصنع فقط) — تُكتب من الـ trigger
-- ---------------------------------------------------------------------
create table public.agro_movement_costs (
  movement_id bigint primary key references public.agro_movements(id) on delete cascade,
  unit_cost numeric(14,4) not null
);
alter table public.agro_movement_costs enable row level security;

-- ---------------------------------------------------------------------
-- العروض (تُحسب لحظيًا وتتجاهل الحركات الملغاة)
-- ---------------------------------------------------------------------
create view public.agro_material_stock with (security_invoker = true) as
select m.id, m.name, m.unit, m.price_per_kg, m.low_stock, m.archived_at,
  coalesce(sum(case mv.type
    when 'purchase' then mv.quantity
    when 'issue' then -mv.quantity
    when 'adjust_material' then mv.quantity
    else 0 end), 0) as balance_kg
from public.agro_materials m
left join public.agro_movements mv on mv.material_id = m.id and mv.voided_at is null
group by m.id;

create view public.agro_product_stock with (security_invoker = true) as
select p.id, p.name, p.sale_price, p.low_stock, p.archived_at,
  coalesce(sum(case mv.type
    when 'production' then mv.quantity
    when 'sale' then -mv.quantity
    when 'adjust_product' then mv.quantity
    else 0 end), 0) as balance
from public.agro_products p
left join public.agro_movements mv on mv.product_id = p.id and mv.voided_at is null
group by p.id;

create view public.agro_product_cost with (security_invoker = true) as
select p.id, p.name, p.sale_price, p.low_stock, p.archived_at,
  coalesce(round(sum(r.quantity_kg * m.price_per_kg), 4), 0) as cost,
  p.sale_price - coalesce(round(sum(r.quantity_kg * m.price_per_kg), 4), 0) as profit,
  count(r.id)::int as recipe_lines
from public.agro_products p
left join public.agro_recipe r on r.product_id = p.id
left join public.agro_materials m on m.id = r.material_id
group by p.id;

-- ---------------------------------------------------------------------
-- حُرّاس الحركات (triggers) — في schema غير مكشوف للـ API
-- تعمل على أي إدخال مهما كان مصدره: تمنع الرصيد السالب، تثبّت المستخدم والوقت،
-- تحدّث سعر الخامة عند الشراء، وتسجّل لقطة التكلفة.
-- ---------------------------------------------------------------------
create schema if not exists agro_private;
revoke all on schema agro_private from public, anon, authenticated;

create function agro_private.fmt(n numeric) returns text
language sql immutable set search_path = '' as $$
  select rtrim(rtrim(round(n, 4)::text, '0'), '.')
$$;

create function agro_private.movements_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_bal numeric;
  v_name text;
  v_price numeric;
  v_archived timestamptz;
  v_parent_type public.agro_movement_type;
  v_parent_voided timestamptz;
begin
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.voided_at := null;
  new.voided_by := null;
  new.prev_unit_price := null;
  new.note := nullif(btrim(new.note), '');

  if new.ref_movement_id is not null then
    select type, voided_at into v_parent_type, v_parent_voided
      from public.agro_movements where id = new.ref_movement_id;
    if not found or v_parent_type <> 'production' or new.type <> 'issue' or v_parent_voided is not null then
      raise exception 'ربط الحركة بحركة أخرى غير صحيح.';
    end if;
  end if;

  if new.material_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('agro_material:' || new.material_id, 0));
    select name, price_per_kg, archived_at into v_name, v_price, v_archived
      from public.agro_materials where id = new.material_id;
    if not found then raise exception 'الخامة غير موجودة.'; end if;
    if v_archived is not null then
      raise exception 'الخامة «%» مؤرشفة — استرجعها أولًا.', v_name;
    end if;
    select balance_kg into v_bal from public.agro_material_stock where id = new.material_id;

    if new.type = 'purchase' then
      if new.unit_price is null then raise exception 'سعر الشراء مطلوب.'; end if;
      new.prev_unit_price := v_price;
    else
      new.unit_price := null;
      if new.type = 'issue' and new.quantity > v_bal then
        raise exception 'الكمية المطلوبة من «%» (%) أكبر من الرصيد المتاح (%).',
          v_name, agro_private.fmt(new.quantity), agro_private.fmt(v_bal);
      elsif new.type = 'adjust_material' and v_bal + new.quantity < 0 then
        raise exception 'لا يمكن أن يصبح رصيد «%» بالسالب.', v_name;
      end if;
    end if;

  elsif new.product_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('agro_product:' || new.product_id, 0));
    select name, sale_price, archived_at into v_name, v_price, v_archived
      from public.agro_products where id = new.product_id;
    if not found then raise exception 'المنتج غير موجود.'; end if;
    if v_archived is not null then
      raise exception 'المنتج «%» مؤرشف — استرجعه أولًا.', v_name;
    end if;
    select balance into v_bal from public.agro_product_stock where id = new.product_id;

    if new.type = 'sale' then
      if new.unit_price is null then new.unit_price := v_price; end if;
      if new.quantity > v_bal then
        raise exception 'الكمية المطلوبة من «%» (%) أكبر من الرصيد المتاح بالمحل (%).',
          v_name, agro_private.fmt(new.quantity), agro_private.fmt(v_bal);
      end if;
    else
      new.unit_price := null;
      if new.type = 'adjust_product' and v_bal + new.quantity < 0 then
        raise exception 'لا يمكن أن يصبح رصيد «%» بالسالب.', v_name;
      end if;
    end if;
  end if;

  return new;
end $$;

create function agro_private.movements_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cost numeric;
begin
  if new.material_id is not null then
    if new.type = 'purchase' then
      update public.agro_materials set price_per_kg = new.unit_price where id = new.material_id;
      v_cost := new.unit_price;
    else
      select price_per_kg into v_cost from public.agro_materials where id = new.material_id;
    end if;
  else
    select cost into v_cost from public.agro_product_cost where id = new.product_id;
  end if;
  insert into public.agro_movement_costs (movement_id, unit_cost) values (new.id, coalesce(v_cost, 0));
  return null;
end $$;

-- التعديل الوحيد المسموح على حركة مسجلة هو إلغاؤها
create function agro_private.movements_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_bal numeric;
  v_name text;
  v_parent_voided timestamptz;
begin
  if old.voided_at is not null then
    raise exception 'هذه الحركة ملغاة بالفعل.';
  end if;
  if new.voided_at is null
     or new.id is distinct from old.id
     or new.type is distinct from old.type
     or new.material_id is distinct from old.material_id
     or new.product_id is distinct from old.product_id
     or new.quantity is distinct from old.quantity
     or new.unit_price is distinct from old.unit_price
     or new.note is distinct from old.note
     or new.created_at is distinct from old.created_at
     or new.created_by is distinct from old.created_by
     or new.ref_movement_id is distinct from old.ref_movement_id
     or new.prev_unit_price is distinct from old.prev_unit_price then
    raise exception 'لا يمكن تعديل حركة مسجلة — يمكن إلغاؤها فقط.';
  end if;
  new.voided_at := now();
  new.voided_by := (select auth.uid());

  if old.ref_movement_id is not null then
    select voided_at into v_parent_voided from public.agro_movements where id = old.ref_movement_id;
    if v_parent_voided is null then
      raise exception 'هذه الحركة خصم تلقائي تابع لتسجيل إنتاج — ألغِ حركة الإنتاج نفسها.';
    end if;
  end if;

  if old.material_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('agro_material:' || old.material_id, 0));
    if old.type = 'purchase' or (old.type = 'adjust_material' and old.quantity > 0) then
      select name, balance_kg into v_name, v_bal from public.agro_material_stock where id = old.material_id;
      if v_bal - old.quantity < 0 then
        raise exception 'لا يمكن إلغاء الحركة: رصيد «%» سيصبح بالسالب لأن جزءًا من هذه الكمية صُرف بالفعل.', v_name;
      end if;
    end if;
  else
    perform pg_advisory_xact_lock(hashtextextended('agro_product:' || old.product_id, 0));
    if old.type = 'production' or (old.type = 'adjust_product' and old.quantity > 0) then
      select name, balance into v_name, v_bal from public.agro_product_stock where id = old.product_id;
      if v_bal - old.quantity < 0 then
        raise exception 'لا يمكن إلغاء الحركة: رصيد «%» سيصبح بالسالب لأن جزءًا من هذه الكمية بيع بالفعل.', v_name;
      end if;
    end if;
  end if;

  return new;
end $$;

create function agro_private.movements_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.voided_at is not null and old.voided_at is null then
    -- إلغاء آخر شراء يرجّع السعر السابق (لو لم يُعدَّل السعر يدويًا بعده)
    if old.type = 'purchase' and old.prev_unit_price is not null then
      update public.agro_materials m set price_per_kg = old.prev_unit_price
      where m.id = old.material_id
        and m.price_per_kg = old.unit_price
        and not exists (
          select 1 from public.agro_movements x
          where x.material_id = old.material_id and x.type = 'purchase'
            and x.voided_at is null and x.id > old.id);
    end if;
    -- إلغاء الإنتاج يلغي خصم الخامات التابع له
    update public.agro_movements set voided_at = now()
    where ref_movement_id = new.id and voided_at is null;
  end if;
  return null;
end $$;

create trigger agro_movements_bi before insert on public.agro_movements
  for each row execute function agro_private.movements_before_insert();
create trigger agro_movements_ai after insert on public.agro_movements
  for each row execute function agro_private.movements_after_insert();
create trigger agro_movements_bu before update on public.agro_movements
  for each row execute function agro_private.movements_before_update();
create trigger agro_movements_au after update on public.agro_movements
  for each row execute function agro_private.movements_after_update();

-- ---------------------------------------------------------------------
-- دوال العمليات (RPC) — SECURITY INVOKER: تعمل بصلاحيات المستخدم وتحت RLS
-- ---------------------------------------------------------------------
create function public.agro_create_material(
  p_name text, p_unit text, p_price numeric, p_low_stock numeric, p_opening_balance numeric)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_id bigint;
begin
  if coalesce(p_opening_balance, 0) < 0 then
    raise exception 'الرصيد الافتتاحي لا يمكن أن يكون سالبًا.';
  end if;
  insert into public.agro_materials (name, unit, price_per_kg, low_stock)
  values (btrim(p_name), coalesce(p_unit, 'kg'), coalesce(p_price, 0), coalesce(p_low_stock, 0))
  returning id into v_id;
  if coalesce(p_opening_balance, 0) > 0 then
    insert into public.agro_movements (type, material_id, quantity, note)
    values ('adjust_material', v_id, p_opening_balance, 'رصيد افتتاحي');
  end if;
  return v_id;
end $$;

create or replace function public.agro_record_purchase(
  p_material_id bigint, p_quantity numeric, p_price_per_kg numeric, p_note text default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_quantity is null or p_quantity <= 0 then raise exception 'اكتب كمية صحيحة.'; end if;
  if p_price_per_kg is null or p_price_per_kg < 0 then raise exception 'اكتب سعرًا صحيحًا.'; end if;
  -- تحديث سعر الخامة ولقطة التكلفة يتمّان في الـ trigger
  insert into public.agro_movements (type, material_id, quantity, unit_price, note)
  values ('purchase', p_material_id, p_quantity, p_price_per_kg, p_note);
end $$;

create function public.agro_record_production(
  p_product_id bigint, p_quantity numeric, p_note text default null, p_consume boolean default true)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_id bigint;
  v_name text;
  v_lines int;
  v_short text;
begin
  if p_quantity is null or p_quantity <= 0 then raise exception 'اكتب كمية صحيحة.'; end if;
  select name into v_name from public.agro_products where id = p_product_id;
  if not found then raise exception 'المنتج غير موجود.'; end if;

  if coalesce(p_consume, true) then
    select count(*) into v_lines from public.agro_recipe where product_id = p_product_id;
    if v_lines = 0 then
      raise exception 'لا توجد تركيبة للمنتج «%» — أضف التركيبة أولًا أو ألغِ خيار خصم الخامات.', v_name;
    end if;
    perform pg_advisory_xact_lock(hashtextextended('agro_material:' || r.material_id, 0))
      from (select material_id from public.agro_recipe where product_id = p_product_id order by material_id) r;
    select string_agg(
             '• ' || s.name || ': المطلوب ' || rtrim(rtrim(round(r.quantity_kg * p_quantity, 4)::text, '0'), '.')
             || ' والمتاح ' || rtrim(rtrim(round(s.balance_kg, 4)::text, '0'), '.'),
             E'\n' order by s.name)
      into v_short
      from public.agro_recipe r
      join public.agro_material_stock s on s.id = r.material_id
     where r.product_id = p_product_id
       and round(r.quantity_kg * p_quantity, 4) > s.balance_kg;
    if v_short is not null then
      raise exception E'الخامات لا تكفي لهذا الإنتاج:\n%', v_short;
    end if;
  end if;

  insert into public.agro_movements (type, product_id, quantity, note)
  values ('production', p_product_id, p_quantity, p_note)
  returning id into v_id;

  if coalesce(p_consume, true) then
    insert into public.agro_movements (type, material_id, quantity, note, ref_movement_id)
    select 'issue', r.material_id, round(r.quantity_kg * p_quantity, 4),
           'خصم تلقائي — إنتاج ' || rtrim(rtrim(round(p_quantity, 4)::text, '0'), '.') || ' × ' || v_name,
           v_id
      from public.agro_recipe r
     where r.product_id = p_product_id and round(r.quantity_kg * p_quantity, 4) > 0
     order by r.material_id;
  end if;
  return v_id;
end $$;

-- الجرد: يُدخل المستخدم الرصيد الفعلي والقاعدة تحسب الفرق لحظتها
create function public.agro_set_material_balance(
  p_material_id bigint, p_actual numeric, p_note text default null)
returns numeric language plpgsql security invoker set search_path = '' as $$
declare
  v_bal numeric;
  v_diff numeric;
begin
  if p_actual is null or p_actual < 0 then raise exception 'اكتب رصيدًا صحيحًا (صفر أو أكثر).'; end if;
  perform pg_advisory_xact_lock(hashtextextended('agro_material:' || p_material_id, 0));
  select balance_kg into v_bal from public.agro_material_stock where id = p_material_id;
  if not found then raise exception 'الخامة غير موجودة.'; end if;
  v_diff := round(p_actual - v_bal, 4);
  if v_diff = 0 then return 0; end if;
  insert into public.agro_movements (type, material_id, quantity, note)
  values ('adjust_material', p_material_id, v_diff,
          coalesce(nullif(btrim(p_note), ''), 'تسوية جرد')
          || ' (الدفتري ' || rtrim(rtrim(round(v_bal, 4)::text, '0'), '.')
          || ' ← الفعلي ' || rtrim(rtrim(round(p_actual, 4)::text, '0'), '.') || ')');
  return v_diff;
end $$;

create function public.agro_set_product_balance(
  p_product_id bigint, p_actual numeric, p_note text default null)
returns numeric language plpgsql security invoker set search_path = '' as $$
declare
  v_bal numeric;
  v_diff numeric;
begin
  if p_actual is null or p_actual < 0 then raise exception 'اكتب رصيدًا صحيحًا (صفر أو أكثر).'; end if;
  perform pg_advisory_xact_lock(hashtextextended('agro_product:' || p_product_id, 0));
  select balance into v_bal from public.agro_product_stock where id = p_product_id;
  if not found then raise exception 'المنتج غير موجود.'; end if;
  v_diff := round(p_actual - v_bal, 4);
  if v_diff = 0 then return 0; end if;
  insert into public.agro_movements (type, product_id, quantity, note)
  values ('adjust_product', p_product_id, v_diff,
          coalesce(nullif(btrim(p_note), ''), 'تسوية جرد')
          || ' (الدفتري ' || rtrim(rtrim(round(v_bal, 4)::text, '0'), '.')
          || ' ← الفعلي ' || rtrim(rtrim(round(p_actual, 4)::text, '0'), '.') || ')');
  return v_diff;
end $$;

create function public.agro_void_movement(p_id bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.agro_movements set voided_at = now() where id = p_id;
  if not found then
    raise exception 'الحركة غير موجودة، أو ملغاة بالفعل، أو ليس لديك صلاحية إلغائها.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- RLS — حسب الدور من جدول agro_user_roles
-- ---------------------------------------------------------------------
alter table public.agro_materials enable row level security;
alter table public.agro_products  enable row level security;
alter table public.agro_recipe    enable row level security;
alter table public.agro_movements enable row level security;

create policy agro_materials_select on public.agro_materials for select to authenticated
  using ((select public.agro_role()) = 'factory');
create policy agro_materials_insert on public.agro_materials for insert to authenticated
  with check ((select public.agro_role()) = 'factory');
create policy agro_materials_update on public.agro_materials for update to authenticated
  using ((select public.agro_role()) = 'factory') with check ((select public.agro_role()) = 'factory');
create policy agro_materials_delete on public.agro_materials for delete to authenticated
  using ((select public.agro_role()) = 'factory');

create policy agro_products_select on public.agro_products for select to authenticated
  using ((select public.agro_role()) in ('factory','store'));
create policy agro_products_insert on public.agro_products for insert to authenticated
  with check ((select public.agro_role()) = 'factory');
create policy agro_products_update on public.agro_products for update to authenticated
  using ((select public.agro_role()) = 'factory') with check ((select public.agro_role()) = 'factory');
create policy agro_products_delete on public.agro_products for delete to authenticated
  using ((select public.agro_role()) = 'factory');

create policy agro_recipe_select on public.agro_recipe for select to authenticated
  using ((select public.agro_role()) = 'factory');
create policy agro_recipe_insert on public.agro_recipe for insert to authenticated
  with check ((select public.agro_role()) = 'factory');
create policy agro_recipe_update on public.agro_recipe for update to authenticated
  using ((select public.agro_role()) = 'factory') with check ((select public.agro_role()) = 'factory');
create policy agro_recipe_delete on public.agro_recipe for delete to authenticated
  using ((select public.agro_role()) = 'factory');

-- المصنع يرى كل الحركات؛ المحل يرى حركات المنتجات فقط
create policy agro_movements_select on public.agro_movements for select to authenticated
  using (
    (select public.agro_role()) = 'factory'
    or ((select public.agro_role()) = 'store' and type in ('production','sale','adjust_product')));
create policy agro_movements_insert on public.agro_movements for insert to authenticated
  with check (
    ((select public.agro_role()) = 'factory' and type in ('purchase','issue','adjust_material','production'))
    or ((select public.agro_role()) = 'store' and type in ('sale','adjust_product')));
-- التعديل = إلغاء فقط (العمود الوحيد المسموح: voided_at، والـ trigger يمنع أي تغيير آخر)
create policy agro_movements_void on public.agro_movements for update to authenticated
  using (
    voided_at is null and (
      ((select public.agro_role()) = 'factory' and type in ('purchase','issue','adjust_material','production'))
      or ((select public.agro_role()) = 'store' and type in ('sale','adjust_product'))))
  with check ((select public.agro_role()) in ('factory','store'));

create policy agro_movement_costs_select on public.agro_movement_costs for select to authenticated
  using ((select public.agro_role()) = 'factory');

-- ---------------------------------------------------------------------
-- الصلاحيات: لا شيء للزائر (anon)، وأقل ما يلزم للمستخدم المسجَّل
-- ---------------------------------------------------------------------
revoke all on public.agro_materials, public.agro_products, public.agro_recipe,
              public.agro_movements, public.agro_movement_costs, public.agro_user_roles,
              public.agro_material_stock, public.agro_product_stock, public.agro_product_cost
  from public, anon, authenticated;

grant select, insert, update, delete on public.agro_materials, public.agro_products, public.agro_recipe to authenticated;
grant select, insert on public.agro_movements to authenticated;
grant update (voided_at) on public.agro_movements to authenticated;
grant select on public.agro_movement_costs, public.agro_user_roles to authenticated;
grant select on public.agro_material_stock, public.agro_product_stock, public.agro_product_cost to authenticated;

revoke all on function public.agro_role() from public, anon;
revoke all on function public.agro_create_material(text, text, numeric, numeric, numeric) from public, anon;
revoke all on function public.agro_record_purchase(bigint, numeric, numeric, text) from public, anon;
revoke all on function public.agro_record_production(bigint, numeric, text, boolean) from public, anon;
revoke all on function public.agro_set_material_balance(bigint, numeric, text) from public, anon;
revoke all on function public.agro_set_product_balance(bigint, numeric, text) from public, anon;
revoke all on function public.agro_void_movement(bigint) from public, anon;
grant execute on function public.agro_role() to authenticated;
grant execute on function public.agro_create_material(text, text, numeric, numeric, numeric) to authenticated;
grant execute on function public.agro_record_purchase(bigint, numeric, numeric, text) to authenticated;
grant execute on function public.agro_record_production(bigint, numeric, text, boolean) to authenticated;
grant execute on function public.agro_set_material_balance(bigint, numeric, text) to authenticated;
grant execute on function public.agro_set_product_balance(bigint, numeric, text) to authenticated;
grant execute on function public.agro_void_movement(bigint) to authenticated;

notify pgrst, 'reload schema';
