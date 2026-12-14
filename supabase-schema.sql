-- =====================================================================
-- NOOLIZHAI WORKS  |  supabase-schema.sql
-- Run once in Supabase: SQL Editor > New query > paste all > Run.
-- Safe to read top to bottom. No passwords or secret keys are in this file.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. PROFILES, ROLES, ADDRESSES
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  email       text,
  mobile      text,
  username    text,
  created_at  timestamptz not null default now()
);

create table public.user_roles (
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null check (role in ('super_admin','inventory_manager','order_manager','production_manager')),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.addresses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  label      text default 'Home',
  full_name  text not null,
  mobile     text not null,
  line1      text not null,
  line2      text,
  city       text not null,
  state      text not null,
  pincode    text not null,
  country    text not null default 'India',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.addresses(user_id);

-- Role helpers. Roles can only be changed in the SQL editor or by a Super Admin through admin_grant_role().
create or replace function public.has_role(p_roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = auth.uid()
                   and (role = 'super_admin' or role = any(p_roles)));
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid());
$$;
create or replace function public.my_roles() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(role), '{}') from public.user_roles where user_id = auth.uid();
$$;

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, mobile)
  values (new.id,
          left(coalesce(new.raw_user_meta_data->>'full_name',''), 120),
          new.email,
          left(coalesce(new.raw_user_meta_data->>'mobile',''), 20))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. BUSINESS SETTINGS (editable in Admin > Business Settings)
-- ---------------------------------------------------------------------
create table public.business_settings (
  key        text primary key,
  value      text not null default '',
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. CATALOGUE LOOKUPS
-- ---------------------------------------------------------------------
create table public.product_categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references public.product_categories(id) on delete set null,
  slug        text not null unique,
  name        text not null,
  description text,
  image_url   text,
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create table public.materials (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  sort_order int not null default 0, is_active boolean not null default true
);
create table public.colours (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  hex text not null check (hex ~ '^#[0-9a-fA-F]{6}$'),
  family text, group_name text,
  shade_level text not null default 'medium' check (shade_level in ('light','medium','dark')),
  sort_order int not null default 0, is_active boolean not null default true
);
create table public.designs (
  id uuid primary key default gen_random_uuid(), name text not null unique, description text,
  sort_order int not null default 0, is_active boolean not null default true
);
create table public.zari_options (
  id uuid primary key default gen_random_uuid(), name text not null unique, hex text,
  sort_order int not null default 0, is_active boolean not null default true
);
create table public.customisation_options (
  id uuid primary key default gen_random_uuid(), name text not null unique, kind text not null default 'imprinting',
  description text, sort_order int not null default 0, is_active boolean not null default true
);

-- ---------------------------------------------------------------------
-- 4. PRODUCTS, IMAGES, VARIANTS
-- ---------------------------------------------------------------------
create table public.products (
  id                uuid primary key default gen_random_uuid(),
  sku               text not null unique check (sku ~ '^[A-Za-z0-9._-]{3,40}$'),
  slug              text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  name              text not null,
  description       text,
  category_id       uuid references public.product_categories(id) on delete set null,
  price             numeric(12,2) not null check (price >= 0),
  discount_price    numeric(12,2) check (discount_price is null or (discount_price >= 0 and discount_price < price)),
  material_id       uuid references public.materials(id) on delete set null,
  colour_name       text,
  colour_hex        text check (colour_hex is null or colour_hex ~ '^#[0-9a-fA-F]{6}$'),
  shade             text,
  weaving_type      text not null default 'not_applicable' check (weaving_type in ('handloom','powerloom','not_applicable')),
  natural_dye       boolean not null default false,
  natural_dye_info  text,
  handloom_verified boolean not null default false,
  specifications    text,
  care_instructions text,
  shipping_info     text,
  status            text not null default 'draft' check (status in ('draft','published','archived')),
  featured          boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- The Handloom Mark can only ever be set on a handloom product.
  constraint handloom_mark_only_handloom check (not handloom_verified or weaving_type = 'handloom')
);
create index on public.products(category_id);
create index on public.products(status, featured);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null, alt text, sort_order int not null default 0
);
create index on public.product_images(product_id);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null unique,
  size text,
  colour_name text,
  price_override numeric(12,2) check (price_override is null or price_override >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.product_variants(product_id);

-- ---------------------------------------------------------------------
-- 5. INVENTORY (changed only through the functions in section 9)
-- ---------------------------------------------------------------------
create table public.inventory (
  variant_id    uuid primary key references public.product_variants(id) on delete cascade,
  on_hand       int not null default 0 check (on_hand >= 0),
  reserved      int not null default 0 check (reserved >= 0),
  sold          int not null default 0 check (sold >= 0),
  damaged       int not null default 0 check (damaged >= 0),
  returned      int not null default 0 check (returned >= 0),
  low_threshold int not null default 3 check (low_threshold >= 0),
  updated_at    timestamptz not null default now(),
  constraint reserved_not_above_on_hand check (reserved <= on_hand)
);
create table public.inventory_transactions (
  id            bigint generated always as identity primary key,
  variant_id    uuid references public.product_variants(id) on delete set null,
  sku           text not null,
  kind          text not null,
  bucket        text not null default 'on_hand',
  prev_quantity int not null,
  change        int not null,
  new_quantity  int not null,
  reason        text,
  admin_id      uuid references auth.users(id) on delete set null,
  order_id      uuid,
  created_at    timestamptz not null default now()
);
create index on public.inventory_transactions(variant_id, created_at desc);

-- New product -> default variant. New variant -> inventory row.
create or replace function public.product_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.product_variants (product_id, sku, size, is_default) values (new.id, new.sku, 'Standard', true);
  return new;
end $$;
create trigger trg_product_default_variant after insert on public.products
  for each row execute function public.product_after_insert();

create or replace function public.variant_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.inventory (variant_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger trg_variant_inventory after insert on public.product_variants
  for each row execute function public.variant_after_insert();

-- Customers never read the inventory table. They see only "available" through this view.
create or replace view public.variant_availability as
  select v.id as variant_id, v.product_id, greatest(i.on_hand - i.reserved, 0) as available
  from public.product_variants v
  join public.inventory i on i.variant_id = v.id
  join public.products p on p.id = v.product_id
  where p.status = 'published' and v.is_active;

-- ---------------------------------------------------------------------
-- 6. CARTS (the website keeps the cart in the browser; these tables are ready for saved carts)
-- ---------------------------------------------------------------------
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  qty int not null check (qty between 1 and 50),
  unique (cart_id, variant_id)
);

-- ---------------------------------------------------------------------
-- 7. DISCOUNTS, ORDERS
-- ---------------------------------------------------------------------
create table public.discounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code)),
  kind text not null check (kind in ('percent','fixed')),
  value numeric(12,2) not null check (value > 0),
  min_purchase numeric(12,2) not null default 0,
  starts_at timestamptz, expires_at timestamptz,
  usage_limit int check (usage_limit is null or usage_limit > 0),
  used_count int not null default 0,
  category_id uuid references public.product_categories(id) on delete set null,
  is_active boolean not null default true,
  check (kind <> 'percent' or value <= 100)
);

create sequence public.order_seq;
create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        text not null unique default ('NW-' || to_char(now(),'YYMM') || '-' || lpad(nextval('public.order_seq')::text, 5, '0')),
  user_id         uuid not null references auth.users(id),
  idempotency_key uuid,
  order_type      text not null default 'ready_made' check (order_type in ('ready_made','custom')),
  status          text not null default 'order_received' check (status in (
                    'order_received','order_confirmed','material_sourced','material_dyed','material_prepared',
                    'weaving_started','weaving_in_progress','weaving_completed','quality_check','finishing',
                    'ready_for_dispatch','shipped','delivered','cancelled')),
  payment_status  text not null default 'pending' check (payment_status in ('pending','paid','failed','refunded')),
  subtotal        numeric(12,2) not null default 0,
  discount_total  numeric(12,2) not null default 0,
  shipping_total  numeric(12,2) not null default 0,
  total           numeric(12,2) not null default 0,
  discount_code   text,
  customer_name   text, customer_email text, customer_mobile text,
  ship_line1 text, ship_line2 text, ship_city text, ship_state text, ship_pincode text, ship_country text default 'India',
  stock_reserved  boolean not null default false,
  stock_deducted  boolean not null default false,
  stock_released  boolean not null default false,
  source_enquiry_id uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index on public.orders(user_id, created_at desc);
create index on public.orders(status);

create table public.order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  sku        text, name text not null, size text,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  qty        int not null check (qty > 0),
  line_total numeric(12,2) not null
);
create index on public.order_items(order_id);

create table public.order_status_history (
  id         bigint generated always as identity primary key,
  order_id   uuid not null references public.orders(id) on delete cascade,
  status     text not null,
  message    text,
  is_public  boolean not null default true,
  photo_url  text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.order_status_history(order_id, created_at);

-- Private notes about any record. Customers can never read this table.
create table public.internal_notes (
  id bigint generated always as identity primary key,
  entity text not null, entity_id uuid not null, note text not null,
  admin_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.internal_notes(entity, entity_id);

-- ---------------------------------------------------------------------
-- 8. ENQUIRIES (custom sarees, natural dye)
-- ---------------------------------------------------------------------
create sequence public.enquiry_seq;
create table public.custom_saree_enquiries (
  id uuid primary key default gen_random_uuid(),
  enquiry_code text not null unique default ('CUS-' || lpad(nextval('public.enquiry_seq')::text, 6, '0')),
  user_id uuid references auth.users(id) on delete set null,
  name text not null, email text not null, mobile text not null,
  material text, colour_name text, colour_hex text, custom_colour_request text,
  design text, zari text, natural_dye boolean not null default false,
  imprinting text, weaving text not null check (weaving in ('handloom','powerloom')),
  quantity int not null check (quantity >= 1 and quantity <= 100000),
  notes text, reference_paths text[] not null default '{}',
  status text not null default 'new' check (status in ('new','in_review','quoted','accepted','rejected','converted')),
  quotation_amount numeric(12,2) check (quotation_amount is null or quotation_amount >= 0),
  quotation_note text,
  converted_order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Powerloom minimum order: 100 sarees, enforced by the database itself.
  constraint powerloom_minimum_100 check (weaving <> 'powerloom' or quantity >= 100)
);
create table public.natural_dye_enquiries (
  id uuid primary key default gen_random_uuid(),
  enquiry_code text not null unique default ('NDE-' || lpad(nextval('public.enquiry_seq')::text, 6, '0')),
  user_id uuid references auth.users(id) on delete set null,
  name text not null, email text not null, mobile text not null,
  source text not null default 'contact' check (source in ('product','custom_saree','contact')),
  product_id uuid references public.products(id) on delete set null,
  preferred_colour text, custom_shade text, message text,
  reference_paths text[] not null default '{}',
  status text not null default 'new' check (status in ('new','in_review','quoted','accepted','rejected','closed')),
  quotation_amount numeric(12,2) check (quotation_amount is null or quotation_amount >= 0),
  quotation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 9. PRODUCTION, ARTISANS, PACKAGING, PROVENANCE, SHIPPING
-- ---------------------------------------------------------------------
create table public.weaving_units (
  id uuid primary key default gen_random_uuid(),
  unit_code text not null unique, name text not null, location text, contact text,
  capabilities text, capacity text, current_workload text,
  status text not null default 'active' check (status in ('active','busy','inactive')),
  created_at timestamptz not null default now()
);
create table public.artisans (
  id uuid primary key default gen_random_uuid(),
  artisan_code text not null unique, name text not null,
  phone text, email text, location text, specialisation text,
  unit_id uuid references public.weaving_units(id) on delete set null,
  is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.production_assignments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  enquiry_id uuid references public.custom_saree_enquiries(id) on delete set null,
  artisan_id uuid references public.artisans(id) on delete set null,
  unit_id uuid references public.weaving_units(id) on delete set null,
  description text,
  status text not null default 'assigned' check (status in ('assigned','in_progress','delayed','completed')),
  expected_date date, completed_date date, delay_note text,
  created_at timestamptz not null default now()
);
create table public.packaging_records (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  packaging_type text not null default 'standard' check (packaging_type in ('standard','branded_premium','gift','special')),
  status text not null default 'pending' check (status in ('pending','in_preparation','packed','quality_checked','ready_for_dispatch')),
  assigned_staff text, prepared_on date, notes text, photo_url text,
  created_at timestamptz not null default now()
);
create table public.shipping_records (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  courier text, tracking_no text, tracking_url text, dispatch_date date, est_delivery date,
  status text not null default 'pending' check (status in ('pending','dispatched','in_transit','delivered','returned')),
  created_at timestamptz not null default now()
);
create table public.provenance_records (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products(id) on delete cascade,
  material_source text, supplier text, sourcing_location text, dyeing_location text,
  weaving_location text, artisan_or_unit text, production_dates text,
  quality_check text, finishing text, story text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 10. NOTIFICATIONS AND ACTIVITY LOG
-- ---------------------------------------------------------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  kind text not null, title text not null, body text, ref_id uuid,
  is_read boolean not null default false, created_at timestamptz not null default now()
);
create table public.admin_activity_logs (
  id bigint generated always as identity primary key,
  admin_id uuid, action text not null, entity text not null, entity_id text,
  details jsonb, created_at timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 10b. TESTIMONIALS AND NEWSLETTER
-- ---------------------------------------------------------------------
create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  author text not null, location text, body text not null,
  is_published boolean not null default false, created_at timestamptz not null default now()
);
create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 160),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 11. TRIGGERS: updated_at, activity log, stock alerts
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger t_touch_products before update on public.products for each row execute function public.touch_updated_at();
create trigger t_touch_orders before update on public.orders for each row execute function public.touch_updated_at();
create trigger t_touch_inventory before update on public.inventory for each row execute function public.touch_updated_at();
create trigger t_touch_cse before update on public.custom_saree_enquiries for each row execute function public.touch_updated_at();
create trigger t_touch_nde before update on public.natural_dye_enquiries for each row execute function public.touch_updated_at();
create trigger t_touch_settings before update on public.business_settings for each row execute function public.touch_updated_at();

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare rid text;
begin
  if auth.uid() is not null and public.is_admin() then
    rid := coalesce(to_jsonb(coalesce(new, old))->>'id', to_jsonb(coalesce(new, old))->>'key');
    insert into public.admin_activity_logs(admin_id, action, entity, entity_id)
    values (auth.uid(), tg_op, tg_table_name, rid);
  end if;
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['products','product_categories','product_variants','business_settings','custom_saree_enquiries',
    'natural_dye_enquiries','discounts','artisans','weaving_units','production_assignments','packaging_records',
    'shipping_records','provenance_records','user_roles','colours','materials','designs','zari_options','customisation_options']
  loop
    execute format('create trigger t_log_%1$s after insert or update or delete on public.%1$s for each row execute function public.log_change()', t);
  end loop;
end $$;

create or replace function public.inventory_alerts() returns trigger
language plpgsql security definer set search_path = public as $$
declare old_av int := old.on_hand - old.reserved; new_av int := new.on_hand - new.reserved; s text;
begin
  select sku into s from public.product_variants where id = new.variant_id;
  if new_av <= 0 and old_av > 0 then
    insert into public.notifications(kind,title,body,ref_id) values ('out_of_stock','Out of stock: '||s,'No units available.',new.variant_id);
  elsif new_av <= new.low_threshold and old_av > old.low_threshold then
    insert into public.notifications(kind,title,body,ref_id) values ('low_stock','Low stock: '||s, new_av||' available.',new.variant_id);
  end if;
  return new;
end $$;
create trigger t_inventory_alerts after update on public.inventory for each row execute function public.inventory_alerts();

-- ---------------------------------------------------------------------
-- 12. SAFE FUNCTIONS (all money, stock and permission logic lives here)
-- ---------------------------------------------------------------------

-- 12a. Place an order. Prices come from the database, never from the browser.
create or replace function public.place_order(p_idempotency uuid, p_items jsonb, p_address jsonb, p_coupon text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  existing uuid; oid uuid; rec record; it record;
  v_sub numeric := 0; v_elig numeric := 0; v_disc numeric := 0; v_ship numeric := 0;
  d public.discounts; unit numeric; free_above numeric; flat numeric;
  nm text; mob text; pin text; ctry text;
begin
  if uid is null then raise exception 'Please sign in to place an order.'; end if;
  if p_idempotency is null then raise exception 'Missing order key.'; end if;
  select id into existing from public.orders where user_id = uid and idempotency_key = p_idempotency;
  if existing is not null then return existing; end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 40 then
    raise exception 'Your cart is empty.'; end if;

  nm := btrim(coalesce(p_address->>'full_name','')); mob := regexp_replace(coalesce(p_address->>'mobile',''), '[\s-]', '', 'g');
  pin := btrim(coalesce(p_address->>'pincode','')); ctry := btrim(coalesce(p_address->>'country','India'));
  if nm = '' or btrim(coalesce(p_address->>'line1','')) = '' or btrim(coalesce(p_address->>'city','')) = ''
     or btrim(coalesce(p_address->>'state','')) = '' then raise exception 'Please complete the delivery address.'; end if;
  if ctry = 'India' then
    if mob !~ '^(\+91)?[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian mobile number.'; end if;
    if pin !~ '^[1-9][0-9]{5}$' then raise exception 'Enter a valid 6-digit PIN code.'; end if;
  end if;

  insert into public.orders(user_id, idempotency_key, customer_name, customer_email, customer_mobile,
      ship_line1, ship_line2, ship_city, ship_state, ship_pincode, ship_country, stock_reserved)
  values (uid, p_idempotency, left(nm,120), (select email from auth.users where id = uid), left(mob,20),
      left(p_address->>'line1',200), left(p_address->>'line2',200), left(p_address->>'city',80),
      left(p_address->>'state',80), pin, ctry, true)
  returning id into oid;

  -- merge duplicate variants and lock in a fixed order (prevents deadlocks and double selling)
  for it in
    select (e->>'variant_id')::uuid as variant_id, sum((e->>'qty')::int) as qty
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    if it.qty < 1 or it.qty > 50 then raise exception 'Invalid quantity.'; end if;
    select v.id vid, v.sku, v.size, v.price_override, v.is_active, p.id pid, p.name, p.price, p.discount_price, p.status, p.category_id,
           i.on_hand, i.reserved
      into rec
      from public.product_variants v join public.products p on p.id = v.product_id
      join public.inventory i on i.variant_id = v.id
      where v.id = it.variant_id for update of i;
    if not found or rec.status <> 'published' or not rec.is_active then raise exception 'An item in your cart is no longer available.'; end if;
    if rec.on_hand - rec.reserved < it.qty then raise exception 'Not enough stock for %.', rec.name; end if;
    unit := coalesce(rec.price_override, rec.discount_price, rec.price);
    insert into public.order_items(order_id, variant_id, product_id, sku, name, size, unit_price, qty, line_total)
      values (oid, rec.vid, rec.pid, rec.sku, rec.name, rec.size, unit, it.qty, unit * it.qty);
    update public.inventory set reserved = reserved + it.qty where variant_id = rec.vid;
    insert into public.inventory_transactions(variant_id, sku, kind, bucket, prev_quantity, change, new_quantity, reason, order_id)
      values (rec.vid, rec.sku, 'reserve', 'reserved', rec.reserved, it.qty, rec.reserved + it.qty, 'Order placed', oid);
    v_sub := v_sub + unit * it.qty;
  end loop;

  if p_coupon is not null and btrim(p_coupon) <> '' then
    select * into d from public.discounts where code = upper(btrim(p_coupon)) for update;
    if not found or not d.is_active or (d.starts_at is not null and d.starts_at > now())
       or (d.expires_at is not null and d.expires_at < now()) or (d.usage_limit is not null and d.used_count >= d.usage_limit) then
      raise exception 'That discount code is not valid.'; end if;
    select coalesce(sum(oi.line_total),0) into v_elig from public.order_items oi join public.products p on p.id = oi.product_id
      where oi.order_id = oid and (d.category_id is null or p.category_id = d.category_id);
    if v_sub < d.min_purchase or v_elig = 0 then raise exception 'That discount code does not apply to this order.'; end if;
    v_disc := case when d.kind = 'percent' then round(v_elig * d.value / 100, 2) else least(d.value, v_elig) end;
    update public.discounts set used_count = used_count + 1 where id = d.id;
  end if;

  select nullif(value,'')::numeric into flat from public.business_settings where key = 'shipping_flat';
  select nullif(value,'')::numeric into free_above from public.business_settings where key = 'free_shipping_above';
  v_ship := coalesce(flat, 0);
  if free_above is not null and v_sub - v_disc >= free_above then v_ship := 0; end if;

  update public.orders set subtotal = v_sub, discount_total = v_disc, shipping_total = v_ship,
      total = greatest(v_sub - v_disc, 0) + v_ship, discount_code = case when v_disc > 0 then upper(btrim(p_coupon)) end
    where id = oid;
  insert into public.order_status_history(order_id, status, message, is_public)
    values (oid, 'order_received', 'We have received your order. Payment is pending until confirmed.', true);
  insert into public.notifications(kind,title,body,ref_id)
    values ('new_order','New order', (select order_no from public.orders where id = oid), oid);
  return oid;
end $$;

-- 12b. Release reserved stock (used on cancellation). Runs at most once per order.
create or replace function public._release_order_stock(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; it record; cur int;
begin
  select * into o from public.orders where id = p_order for update;
  if o.stock_reserved and not o.stock_released and not o.stock_deducted then
    for it in select * from public.order_items where order_id = p_order and variant_id is not null order by variant_id loop
      select reserved into cur from public.inventory where variant_id = it.variant_id for update;
      update public.inventory set reserved = greatest(reserved - it.qty, 0) where variant_id = it.variant_id;
      insert into public.inventory_transactions(variant_id, sku, kind, bucket, prev_quantity, change, new_quantity, reason, admin_id, order_id)
        values (it.variant_id, it.sku, 'release', 'reserved', cur, -it.qty, greatest(cur - it.qty,0), p_reason, auth.uid(), p_order);
    end loop;
    if o.discount_code is not null then
      update public.discounts set used_count = greatest(used_count - 1, 0) where code = o.discount_code;
    end if;
    update public.orders set stock_released = true where id = p_order;
  end if;
end $$;

-- 12c. Customer cancels their own order (only before it is confirmed and while unpaid).
create or replace function public.customer_cancel_order(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status <> 'order_received' or o.payment_status = 'paid' then
    raise exception 'This order can no longer be cancelled online. Please contact us.'; end if;
  perform public._release_order_stock(p_order, 'Cancelled by customer');
  update public.orders set status = 'cancelled' where id = p_order;
  insert into public.order_status_history(order_id, status, message, is_public) values (p_order, 'cancelled', 'Order cancelled by you.', true);
  insert into public.notifications(kind,title,body,ref_id) values ('cancellation','Order cancelled by customer', o.order_no, p_order);
end $$;

-- 12d. Admin updates an order's stage. Stock moves only once.
create or replace function public.admin_update_order(p_order uuid, p_status text, p_message text default null,
  p_public boolean default true, p_photo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; it record; cur int; cur_on int;
begin
  if not public.has_role(array['order_manager','production_manager']) then raise exception 'Not allowed.'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled.'; end if;
  if p_status = 'cancelled' then
    if o.status in ('shipped','delivered') then raise exception 'Shipped orders cannot be cancelled. Record a return in Inventory.'; end if;
    perform public._release_order_stock(p_order, 'Cancelled by admin');
  elsif p_status = 'shipped' and o.stock_reserved and not o.stock_deducted and not o.stock_released then
    for it in select * from public.order_items where order_id = p_order and variant_id is not null order by variant_id loop
      select on_hand, reserved into cur_on, cur from public.inventory where variant_id = it.variant_id for update;
      update public.inventory set on_hand = on_hand - it.qty, reserved = reserved - it.qty, sold = sold + it.qty where variant_id = it.variant_id;
      insert into public.inventory_transactions(variant_id, sku, kind, bucket, prev_quantity, change, new_quantity, reason, admin_id, order_id)
        values (it.variant_id, it.sku, 'sale', 'on_hand', cur_on, -it.qty, cur_on - it.qty, 'Order shipped', auth.uid(), p_order);
    end loop;
    update public.orders set stock_deducted = true where id = p_order;
  end if;
  update public.orders set status = p_status where id = p_order;
  insert into public.order_status_history(order_id, status, message, is_public, photo_url, created_by)
    values (p_order, p_status, nullif(btrim(coalesce(p_message,'')),''), p_public, nullif(p_photo,''), auth.uid());
end $$;

-- 12e. Admin records a payment that was really received (bank/UPI/cash). Nothing is "paid" automatically.
create or replace function public.admin_set_payment(p_order uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['order_manager']) then raise exception 'Not allowed.'; end if;
  if p_status not in ('pending','paid','failed','refunded') then raise exception 'Invalid payment status.'; end if;
  update public.orders set payment_status = p_status where id = p_order;
  insert into public.internal_notes(entity, entity_id, note, admin_id) values ('order', p_order, 'Payment set to '||p_status||coalesce(': '||p_note,''), auth.uid());
end $$;

-- 12f. Stock changes (add, reduce, damaged, returned, correction).
create or replace function public.admin_adjust_stock(p_variant uuid, p_action text, p_qty int, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare inv public.inventory; s text; newv int;
begin
  if not public.has_role(array['inventory_manager']) then raise exception 'Not allowed.'; end if;
  if p_qty is null or p_qty < 0 or (p_action <> 'correction' and p_qty = 0) then raise exception 'Enter a valid quantity.'; end if;
  select * into inv from public.inventory where variant_id = p_variant for update;
  if not found then raise exception 'Variant not found.'; end if;
  select sku into s from public.product_variants where id = p_variant;
  newv := case p_action
    when 'add' then inv.on_hand + p_qty when 'returned' then inv.on_hand + p_qty
    when 'reduce' then inv.on_hand - p_qty when 'damaged' then inv.on_hand - p_qty
    when 'correction' then p_qty else null end;
  if newv is null then raise exception 'Unknown action.'; end if;
  if newv < inv.reserved then raise exception 'That would leave less stock than is reserved for orders (% reserved).', inv.reserved; end if;
  update public.inventory set on_hand = newv,
      damaged = damaged + case when p_action = 'damaged' then p_qty else 0 end,
      returned = returned + case when p_action = 'returned' then p_qty else 0 end
    where variant_id = p_variant;
  insert into public.inventory_transactions(variant_id, sku, kind, bucket, prev_quantity, change, new_quantity, reason, admin_id)
    values (p_variant, s, p_action, 'on_hand', inv.on_hand, newv - inv.on_hand, newv, nullif(btrim(coalesce(p_reason,'')),''), auth.uid());
end $$;

create or replace function public.admin_set_threshold(p_variant uuid, p_threshold int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['inventory_manager']) then raise exception 'Not allowed.'; end if;
  if p_threshold is null or p_threshold < 0 then raise exception 'Invalid threshold.'; end if;
  update public.inventory set low_threshold = p_threshold where variant_id = p_variant;
end $$;

-- 12g. Enquiries: anyone may submit; the database validates everything.
create or replace function public.submit_custom_enquiry(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare q int; w text; code text; em text; mob text; nm text;
begin
  nm := btrim(coalesce(p->>'name','')); em := btrim(coalesce(p->>'email','')); mob := btrim(coalesce(p->>'mobile',''));
  if nm = '' or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(mob) < 7 then raise exception 'Please enter your name, a valid email and mobile number.'; end if;
  w := coalesce(p->>'weaving','');
  if w not in ('handloom','powerloom') then raise exception 'Choose handloom or powerloom.'; end if;
  begin q := (p->>'quantity')::int; exception when others then raise exception 'Enter a valid quantity.'; end;
  if q is null or q < 1 then raise exception 'Enter a valid quantity.'; end if;
  if w = 'powerloom' and q < 100 then raise exception 'Powerloom orders have a minimum quantity of 100 sarees.'; end if;
  insert into public.custom_saree_enquiries(user_id, name, email, mobile, material, colour_name, colour_hex, custom_colour_request,
      design, zari, natural_dye, imprinting, weaving, quantity, notes, reference_paths)
  values (auth.uid(), left(nm,120), left(em,160), left(mob,20), left(p->>'material',80), left(p->>'colour_name',80),
      case when p->>'colour_hex' ~ '^#[0-9a-fA-F]{6}$' then p->>'colour_hex' end, left(p->>'custom_colour_request',500),
      left(p->>'design',80), left(p->>'zari',80), coalesce((p->>'natural_dye')::boolean,false), left(p->>'imprinting',300),
      w, q, left(p->>'notes',2000),
      coalesce((select array_agg(x) from (select jsonb_array_elements_text(coalesce(p->'reference_paths','[]'::jsonb)) x limit 5) s), '{}'))
  returning enquiry_code into code;
  insert into public.notifications(kind,title,body) values ('new_custom_enquiry','New custom saree enquiry', code);
  return code;
end $$;

create or replace function public.submit_natural_dye_enquiry(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare code text; em text; mob text; nm text;
begin
  nm := btrim(coalesce(p->>'name','')); em := btrim(coalesce(p->>'email','')); mob := btrim(coalesce(p->>'mobile',''));
  if nm = '' or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(mob) < 7 then raise exception 'Please enter your name, a valid email and mobile number.'; end if;
  insert into public.natural_dye_enquiries(user_id, name, email, mobile, source, product_id, preferred_colour, custom_shade, message, reference_paths)
  values (auth.uid(), left(nm,120), left(em,160), left(mob,20),
      case when p->>'source' in ('product','custom_saree','contact') then p->>'source' else 'contact' end,
      (select id from public.products where id::text = p->>'product_id'),
      left(p->>'preferred_colour',80), left(p->>'custom_shade',200), left(p->>'message',2000),
      coalesce((select array_agg(x) from (select jsonb_array_elements_text(coalesce(p->'reference_paths','[]'::jsonb)) x limit 5) s), '{}'))
  returning enquiry_code into code;
  insert into public.notifications(kind,title,body) values ('new_dye_enquiry','New natural dye enquiry', code);
  return code;
end $$;

-- 12h. Turn an accepted custom enquiry into a real order (admin only).
create or replace function public.admin_convert_enquiry(p_enquiry uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare e public.custom_saree_enquiries; uid uuid; oid uuid; a public.addresses;
begin
  if not public.has_role(array['order_manager']) then raise exception 'Not allowed.'; end if;
  select * into e from public.custom_saree_enquiries where id = p_enquiry for update;
  if not found then raise exception 'Enquiry not found.'; end if;
  if e.status <> 'accepted' then raise exception 'Mark the enquiry as accepted first.'; end if;
  if coalesce(e.quotation_amount,0) <= 0 then raise exception 'Add a quotation amount first.'; end if;
  if e.converted_order_id is not null then return e.converted_order_id; end if;
  uid := coalesce(e.user_id, (select id from public.profiles where lower(email) = lower(e.email) limit 1));
  if uid is null then raise exception 'This customer has no account yet. Ask them to sign up with the same email, then convert.'; end if;
  select * into a from public.addresses where user_id = uid order by is_default desc, created_at desc limit 1;
  insert into public.orders(user_id, order_type, status, subtotal, total, customer_name, customer_email, customer_mobile,
      ship_line1, ship_line2, ship_city, ship_state, ship_pincode, ship_country, source_enquiry_id)
    values (uid, 'custom', 'order_confirmed', e.quotation_amount, e.quotation_amount, e.name, e.email, e.mobile,
      a.line1, a.line2, a.city, a.state, a.pincode, coalesce(a.country,'India'), e.id)
    returning id into oid;
  insert into public.order_items(order_id, name, unit_price, qty, line_total)
    values (oid, 'Custom saree ('||e.enquiry_code||')', round(e.quotation_amount / e.quantity, 2), e.quantity, e.quotation_amount);
  insert into public.order_status_history(order_id, status, message, created_by)
    values (oid, 'order_confirmed', 'Your custom saree quotation was accepted and the order is confirmed.', auth.uid());
  update public.custom_saree_enquiries set status = 'converted', converted_order_id = oid where id = p_enquiry;
  return oid;
end $$;

-- 12i. Super Admin grants or removes staff roles.
create or replace function public.admin_grant_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.has_role(array[]::text[]) then raise exception 'Only a Super Admin can do this.'; end if;
  select id into uid from auth.users where lower(email) = lower(btrim(p_email));
  if uid is null then raise exception 'No account with that email. Ask them to sign up first.'; end if;
  insert into public.user_roles(user_id, role) values (uid, p_role) on conflict do nothing;
end $$;
create or replace function public.admin_revoke_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.has_role(array[]::text[]) then raise exception 'Only a Super Admin can do this.'; end if;
  select id into uid from auth.users where lower(email) = lower(btrim(p_email));
  if uid = auth.uid() and p_role = 'super_admin' then raise exception 'You cannot remove your own Super Admin role.'; end if;
  delete from public.user_roles where user_id = uid and role = p_role;
end $$;

-- Who may call what
revoke all on function public.place_order(uuid,jsonb,jsonb,text), public.customer_cancel_order(uuid),
  public.admin_update_order(uuid,text,text,boolean,text), public.admin_set_payment(uuid,text,text),
  public.admin_adjust_stock(uuid,text,int,text), public.admin_set_threshold(uuid,int),
  public.admin_convert_enquiry(uuid), public.admin_grant_role(text,text), public.admin_revoke_role(text,text),
  public._release_order_stock(uuid,text) from public, anon;
grant execute on function public.place_order(uuid,jsonb,jsonb,text), public.customer_cancel_order(uuid),
  public.admin_update_order(uuid,text,text,boolean,text), public.admin_set_payment(uuid,text,text),
  public.admin_adjust_stock(uuid,text,int,text), public.admin_set_threshold(uuid,int),
  public.admin_convert_enquiry(uuid), public.admin_grant_role(text,text), public.admin_revoke_role(text,text) to authenticated;
revoke all on function public.submit_custom_enquiry(jsonb), public.submit_natural_dye_enquiry(jsonb) from public;
grant execute on function public.submit_custom_enquiry(jsonb), public.submit_natural_dye_enquiry(jsonb) to anon, authenticated;
grant select on public.variant_availability to anon, authenticated;

-- ---------------------------------------------------------------------
-- 13. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- profiles / addresses / roles
create policy profiles_read   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy addr_all        on public.addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy addr_admin_read on public.addresses for select using (public.has_role(array['order_manager']));
-- NO insert/update/delete policies on user_roles: customers can never make themselves admins.
create policy roles_read      on public.user_roles for select using (user_id = auth.uid() or public.has_role(array[]::text[]));

-- settings: public read, Super Admin write
create policy settings_read  on public.business_settings for select using (true);
create policy settings_write on public.business_settings for all using (public.has_role(array[]::text[])) with check (public.has_role(array[]::text[]));

-- catalogue lookups: public read of active rows; inventory_manager writes
do $$ declare t text; begin
  foreach t in array array['product_categories','materials','colours','designs','zari_options','customisation_options'] loop
    execute format('create policy %1$s_read on public.%1$s for select using (is_active or public.is_admin())', t);
    execute format('create policy %1$s_write on public.%1$s for all using (public.has_role(array[''inventory_manager''])) with check (public.has_role(array[''inventory_manager'']))', t);
  end loop;
end $$;

-- products
create policy products_read  on public.products for select using (status = 'published' or public.is_admin());
create policy products_write on public.products for all using (public.has_role(array['inventory_manager'])) with check (public.has_role(array['inventory_manager']));
create policy images_read    on public.product_images for select using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published') or public.is_admin());
create policy images_write   on public.product_images for all using (public.has_role(array['inventory_manager'])) with check (public.has_role(array['inventory_manager']));
create policy variants_read  on public.product_variants for select using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published') or public.is_admin());
create policy variants_write on public.product_variants for all using (public.has_role(array['inventory_manager'])) with check (public.has_role(array['inventory_manager']));
create policy provenance_read  on public.provenance_records for select using ((verified and exists (select 1 from public.products p where p.id = product_id and p.status = 'published')) or public.is_admin());
create policy provenance_write on public.provenance_records for all using (public.has_role(array['inventory_manager','production_manager'])) with check (public.has_role(array['inventory_manager','production_manager']));

-- inventory: admins read only; changes via admin_adjust_stock()
create policy inventory_read on public.inventory for select using (public.is_admin());
create policy invtx_read     on public.inventory_transactions for select using (public.is_admin());

-- carts
create policy cart_own  on public.carts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy citem_own on public.cart_items for all
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()));

-- orders: customers see only their own; all changes go through functions
create policy orders_read on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy oitems_read on public.order_items for select using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));
create policy ohist_read  on public.order_status_history for select using (public.is_admin() or (is_public and exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())));
create policy notes_admin on public.internal_notes for all using (public.is_admin()) with check (public.is_admin() and admin_id = auth.uid());

-- discounts
create policy discounts_admin on public.discounts for all using (public.has_role(array['order_manager'])) with check (public.has_role(array['order_manager']));

-- enquiries: customers see their own; staff update; submit only via functions
create policy cse_read   on public.custom_saree_enquiries for select using (user_id = auth.uid() or public.is_admin());
create policy cse_update on public.custom_saree_enquiries for update using (public.has_role(array['order_manager'])) with check (public.has_role(array['order_manager']));
create policy nde_read   on public.natural_dye_enquiries for select using (user_id = auth.uid() or public.is_admin());
create policy nde_update on public.natural_dye_enquiries for update using (public.has_role(array['order_manager'])) with check (public.has_role(array['order_manager']));

-- production, artisans (private contacts), packaging
create policy units_admin   on public.weaving_units for all using (public.has_role(array['production_manager'])) with check (public.has_role(array['production_manager']));
create policy artisans_admin on public.artisans for all using (public.has_role(array['production_manager'])) with check (public.has_role(array['production_manager']));
create policy prod_admin    on public.production_assignments for all using (public.has_role(array['production_manager'])) with check (public.has_role(array['production_manager']));
create policy pack_admin    on public.packaging_records for all using (public.has_role(array['order_manager','production_manager'])) with check (public.has_role(array['order_manager','production_manager']));
create policy ship_admin    on public.shipping_records for all using (public.has_role(array['order_manager'])) with check (public.has_role(array['order_manager']));
create policy ship_customer on public.shipping_records for select using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));


-- testimonials: public sees only published; newsletter: anyone can subscribe, only staff can read
create policy testi_read  on public.testimonials for select using (is_published or public.is_admin());
create policy testi_write on public.testimonials for all using (public.has_role(array['inventory_manager'])) with check (public.has_role(array['inventory_manager']));
create policy news_insert on public.newsletter_subscribers for insert to anon, authenticated with check (true);
create policy news_read   on public.newsletter_subscribers for select using (public.is_admin());

-- notifications and logs
create policy notif_read   on public.notifications for select using (public.is_admin());
create policy notif_update on public.notifications for update using (public.is_admin()) with check (public.is_admin());
create policy logs_read    on public.admin_activity_logs for select using (public.has_role(array[]::text[]));

-- ---------------------------------------------------------------------
-- 14. STORAGE BUCKETS AND POLICIES
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-images',   'product-images',   true,  5242880, array['image/jpeg','image/png','image/webp']),
  ('site-media',       'site-media',       true,  52428800, array['image/jpeg','image/png','image/webp','image/svg+xml','video/mp4','video/webm']),
  ('production-photos','production-photos',true,  5242880, array['image/jpeg','image/png','image/webp']),
  ('reference-uploads','reference-uploads',false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "public buckets readable" on storage.objects for select
  using (bucket_id in ('product-images','site-media','production-photos'));
create policy "staff write product-images" on storage.objects for all
  using (bucket_id in ('product-images','site-media') and public.has_role(array['inventory_manager']))
  with check (bucket_id in ('product-images','site-media') and public.has_role(array['inventory_manager']));
create policy "staff write production-photos" on storage.objects for all
  using (bucket_id = 'production-photos' and public.has_role(array['order_manager','production_manager']))
  with check (bucket_id = 'production-photos' and public.has_role(array['order_manager','production_manager']));
-- Customers (even signed out) may upload reference pictures into the enquiries/ folder only; only staff can view them.
create policy "anyone uploads references" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'reference-uploads' and (storage.foldername(name))[1] = 'enquiries');
create policy "staff read references" on storage.objects for select
  using (bucket_id = 'reference-uploads' and public.is_admin());

-- ---------------------------------------------------------------------
-- 15. STARTER DATA (settings, categories, options). No demo products are created.
-- ---------------------------------------------------------------------
insert into public.business_settings(key, value) values
  ('business_name','NOOLIZHAI WORKS'),
  ('business_email','noolizhaiworks@gmail.com'),
  ('business_phone','+91 76049 57571'),
  ('business_whatsapp','917604957571'),
  ('tagline','An Exclusive Handloom Saree Store'),
  ('shipping_flat','0'),
  ('free_shipping_above',''),
  ('handloom_mark_url',''),
  ('hero_video_url',''),
  ('story_text','Noolizhai Works is a premium Indian textile and handloom business. We bring traditional craftsmanship to a modern wardrobe: handloom sarees, handloom shirts, natural-dyed clothing and sarees made around your choices.'),
  ('craftsmanship_text','A handloom saree takes shape one pass of the shuttle at a time. Yarn is prepared and dyed, the warp is set on the loom, and the body, border and pallu are woven by hand.')
on conflict (key) do nothing;

insert into public.product_categories(slug, name, description, sort_order) values
  ('kanchipuram-silk-sarees','Kanchipuram Silk Sarees','Silk and zari from a celebrated weaving tradition',10),
  ('pure-silk-sarees','Pure Silk Sarees','Fluid drape and quiet lustre',20),
  ('raw-silk-sarees','Raw Silk Sarees','Textured silk with natural character',30),
  ('cotton-sarees','Cotton Sarees','Breathable weaves for every day',40),
  ('cora-cotton-sarees','Cora Cotton Sarees','Light, crisp and airy',50),
  ('exclusive-handloom-sarees','Exclusive Handloom Sarees','Limited pieces from the loom',60),
  ('custom-sarees','Custom Sarees','Made around your choices',70),
  ('natural-dyed-sarees','Natural-Dyed Sarees','Colour drawn from natural sources',80),
  ('handloom-shirts','Handloom Shirts','Woven fabric, tailored form',90),
  ('natural-dyed-shirts','Natural-Dyed Shirts','Earth tones to wear daily',100),
  ('natural-dyed-jeans','Natural-Dyed Jeans','Denim with a natural-dye approach',110),
  ('other-textiles','Other Textile Products','More from the workshop',120)
on conflict (slug) do nothing;

insert into public.materials(name, sort_order) values ('Pure silk',10),('Raw silk',20),('Cotton',30),('Cora cotton',40),('Kanchipuram silk',50) on conflict (name) do nothing;
insert into public.designs(name, sort_order) values ('Traditional',10),('Royal',20),('Temple-inspired',30),('Floral',40),('Geometric',50),('Contemporary',60) on conflict (name) do nothing;
insert into public.zari_options(name, hex, sort_order) values ('Normal','#b8860b',10),('Gold','#d4af37',20),('Silver','#c0c0c0',30) on conflict (name) do nothing;
insert into public.customisation_options(name, kind, description, sort_order) values
  ('Name or monogram imprint','imprinting','A name or initials woven or printed as agreed',10),
  ('Logo imprint','imprinting','Your logo, for group or corporate orders',20) on conflict (name) do nothing;

-- Colour palette (light, medium and dark versions of each named colour)
insert into public.colours (name,hex,family,group_name,shade_level,sort_order) values
  ('Red','#d32f2f','Red','basic','medium',10),
  ('Light Red','#e78d8d','Red','basic','light',11),
  ('Dark Red','#891f1f','Red','basic','dark',12),
  ('Maroon','#800000','Red','traditional','medium',20),
  ('Light Maroon','#b97373','Red','traditional','light',21),
  ('Dark Maroon','#530000','Red','traditional','dark',22),
  ('Crimson','#dc143c','Red','jewel','medium',30),
  ('Light Crimson','#ec7e94','Red','jewel','light',31),
  ('Dark Crimson','#8f0d27','Red','jewel','dark',32),
  ('Scarlet','#ff2400','Red','basic','medium',40),
  ('Light Scarlet','#ff8773','Red','basic','light',41),
  ('Dark Scarlet','#a61700','Red','basic','dark',42),
  ('Vermilion','#e34234','Red','traditional','medium',50),
  ('Light Vermilion','#f0978f','Red','traditional','light',51),
  ('Dark Vermilion','#942b22','Red','traditional','dark',52),
  ('Pink','#f06292','Pink','basic','medium',60),
  ('Light Pink','#f7a9c3','Pink','basic','light',61),
  ('Dark Pink','#9c405f','Pink','basic','dark',62),
  ('Rose','#e8588a','Pink','basic','medium',70),
  ('Light Rose','#f2a3bf','Pink','basic','light',71),
  ('Dark Rose','#97395a','Pink','basic','dark',72),
  ('Blush','#f4c2c2','Pink','pastel','medium',80),
  ('Light Blush','#f9dddd','Pink','pastel','light',81),
  ('Dark Blush','#9f7e7e','Pink','pastel','dark',82),
  ('Magenta','#c2185b','Pink','jewel','medium',90),
  ('Light Magenta','#dd80a5','Pink','jewel','light',91),
  ('Dark Magenta','#7e103b','Pink','jewel','dark',92),
  ('Fuchsia','#d81b9a','Pink','jewel','medium',100),
  ('Light Fuchsia','#ea82c7','Pink','jewel','light',101),
  ('Dark Fuchsia','#8c1264','Pink','jewel','dark',102),
  ('Orange','#f57c00','Orange','basic','medium',110),
  ('Light Orange','#fab773','Orange','basic','light',111),
  ('Dark Orange','#9f5100','Orange','basic','dark',112),
  ('Saffron','#f4801e','Orange','traditional','medium',120),
  ('Light Saffron','#f9b983','Orange','traditional','light',121),
  ('Dark Saffron','#9f5314','Orange','traditional','dark',122),
  ('Peach','#ffcba4','Orange','pastel','medium',130),
  ('Light Peach','#ffe2cd','Orange','pastel','light',131),
  ('Dark Peach','#a6846b','Orange','pastel','dark',132),
  ('Coral','#ff7f50','Orange','basic','medium',140),
  ('Light Coral','#ffb99f','Orange','basic','light',141),
  ('Dark Coral','#a65334','Orange','basic','dark',142),
  ('Yellow','#fbc02d','Yellow','basic','medium',150),
  ('Light Yellow','#fddc8c','Yellow','basic','light',151),
  ('Dark Yellow','#a37d1d','Yellow','basic','dark',152),
  ('Mustard','#d4a017','Yellow','earthy','medium',160),
  ('Light Mustard','#e7cb7f','Yellow','earthy','light',161),
  ('Dark Mustard','#8a680f','Yellow','earthy','dark',162),
  ('Gold','#c9a227','Yellow','traditional','medium',170),
  ('Light Gold','#e1cc88','Yellow','traditional','light',171),
  ('Dark Gold','#836919','Yellow','traditional','dark',172),
  ('Amber','#ffb300','Yellow','basic','medium',180),
  ('Light Amber','#ffd573','Yellow','basic','light',181),
  ('Dark Amber','#a67400','Yellow','basic','dark',182),
  ('Green','#388e3c','Green','basic','medium',190),
  ('Light Green','#92c194','Green','basic','light',191),
  ('Dark Green','#245c27','Green','basic','dark',192),
  ('Olive','#808000','Green','earthy','medium',200),
  ('Light Olive','#b9b973','Green','earthy','light',201),
  ('Dark Olive','#535300','Green','earthy','dark',202),
  ('Emerald','#0b8457','Green','jewel','medium',210),
  ('Light Emerald','#79bba3','Green','jewel','light',211),
  ('Dark Emerald','#075639','Green','jewel','dark',212),
  ('Mint','#a8e6cf','Green','pastel','medium',220),
  ('Light Mint','#cff1e5','Green','pastel','light',221),
  ('Dark Mint','#6d9687','Green','pastel','dark',222),
  ('Sage','#9caf88','Green','earthy','medium',230),
  ('Light Sage','#c9d3be','Green','earthy','light',231),
  ('Dark Sage','#657258','Green','earthy','dark',232),
  ('Teal','#00796b','Green','jewel','medium',240),
  ('Light Teal','#73b5ae','Green','jewel','light',241),
  ('Dark Teal','#004f46','Green','jewel','dark',242),
  ('Blue','#1976d2','Blue','basic','medium',250),
  ('Light Blue','#80b4e6','Blue','basic','light',251),
  ('Dark Blue','#104d88','Blue','basic','dark',252),
  ('Navy','#1a237e','Blue','basic','medium',260),
  ('Light Navy','#8186b8','Blue','basic','light',261),
  ('Dark Navy','#111752','Blue','basic','dark',262),
  ('Royal Blue','#2a4fd6','Blue','jewel','medium',270),
  ('Light Royal Blue','#8a9ee8','Blue','jewel','light',271),
  ('Dark Royal Blue','#1b338b','Blue','jewel','dark',272),
  ('Sky Blue','#87ceeb','Blue','pastel','medium',280),
  ('Light Sky Blue','#bde4f4','Blue','pastel','light',281),
  ('Dark Sky Blue','#588699','Blue','pastel','dark',282),
  ('Indigo','#3f3a8c','Blue','traditional','medium',290),
  ('Light Indigo','#9593c0','Blue','traditional','light',291),
  ('Dark Indigo','#29265b','Blue','traditional','dark',292),
  ('Turquoise','#1fb5ad','Blue','jewel','medium',300),
  ('Light Turquoise','#84d6d2','Blue','jewel','light',301),
  ('Dark Turquoise','#147670','Blue','jewel','dark',302),
  ('Purple','#7b1fa2','Purple','basic','medium',310),
  ('Light Purple','#b684cc','Purple','basic','light',311),
  ('Dark Purple','#501469','Purple','basic','dark',312),
  ('Violet','#8e44ad','Purple','jewel','medium',320),
  ('Light Violet','#c198d2','Purple','jewel','light',321),
  ('Dark Violet','#5c2c70','Purple','jewel','dark',322),
  ('Lavender','#c8b6e2','Purple','pastel','medium',330),
  ('Light Lavender','#e1d7ef','Purple','pastel','light',331),
  ('Dark Lavender','#827693','Purple','pastel','dark',332),
  ('Plum','#6d2b5e','Purple','jewel','medium',340),
  ('Light Plum','#af8aa6','Purple','jewel','light',341),
  ('Dark Plum','#471c3d','Purple','jewel','dark',342),
  ('Brown','#795548','Brown','earthy','medium',350),
  ('Light Brown','#b5a29a','Brown','earthy','light',351),
  ('Dark Brown','#4f372f','Brown','earthy','dark',352),
  ('Chocolate','#4e2a1e','Brown','earthy','medium',360),
  ('Light Chocolate','#9e8a83','Brown','earthy','light',361),
  ('Dark Chocolate','#331b14','Brown','earthy','dark',362),
  ('Tan','#c8a27a','Brown','earthy','medium',370),
  ('Light Tan','#e1ccb6','Brown','earthy','light',371),
  ('Dark Tan','#82694f','Brown','earthy','dark',372),
  ('Beige','#e0cfae','Brown','neutral','medium',380),
  ('Light Beige','#eee5d2','Brown','neutral','light',381),
  ('Dark Beige','#928771','Brown','neutral','dark',382),
  ('Terracotta','#c1664a','Brown','earthy','medium',390),
  ('Light Terracotta','#ddab9b','Brown','earthy','light',391),
  ('Dark Terracotta','#7d4230','Brown','earthy','dark',392),
  ('White','#ffffff','Neutral','neutral','medium',400),
  ('Dark White','#a6a6a6','Neutral','neutral','dark',402),
  ('Ivory','#f5efdc','Neutral','neutral','medium',410),
  ('Dark Ivory','#9f9b8f','Neutral','neutral','dark',412),
  ('Cream','#f3e8c8','Neutral','neutral','medium',420),
  ('Dark Cream','#9e9782','Neutral','neutral','dark',422),
  ('Grey','#8c8c8c','Neutral','neutral','medium',430),
  ('Light Grey','#c0c0c0','Neutral','neutral','light',431),
  ('Dark Grey','#5b5b5b','Neutral','neutral','dark',432),
  ('Silver','#c0c0c0','Neutral','neutral','medium',440),
  ('Light Silver','#dcdcdc','Neutral','neutral','light',441),
  ('Dark Silver','#7d7d7d','Neutral','neutral','dark',442),
  ('Charcoal','#36393d','Neutral','neutral','medium',450),
  ('Light Charcoal','#909294','Neutral','neutral','light',451),
  ('Black','#111111','Neutral','neutral','medium',460)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------
-- 16. YOUR FIRST SUPER ADMIN  (do this AFTER you create your admin account on the website)
-- 1) Open your website > Account > Sign up with the email you want to use as admin.
-- 2) Come back here, replace the email below, remove the two dashes at the start of the line, and Run it.
-- ---------------------------------------------------------------------
-- insert into public.user_roles(user_id, role) select id, 'super_admin' from auth.users where email = 'YOUR-ADMIN-EMAIL@example.com';
