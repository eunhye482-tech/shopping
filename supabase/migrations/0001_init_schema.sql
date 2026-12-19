-- 루시(LUCY) 반려동물 의류 쇼핑몰 기본 스키마
-- 주문 생성/결제 승인/재고 차감은 Edge Function(service_role)에서만 처리한다.

create extension if not exists pgcrypto;

-- ───────── 공통 ─────────
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- ───────── 회원 ─────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  phone text,
  role text not null default 'customer' check (role in ('customer','admin')),
  points integer not null default 0 check (points >= 0),
  marketing_agreed boolean not null default false,
  pet_name text,
  pet_breed text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, phone)
  values (new.id, new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'phone');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 회원은 role/points 를 직접 바꿀 수 없다
create or replace function public.protect_profile_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() and coalesce(auth.role(),'') <> 'service_role' then
    new.role := old.role;
    new.points := old.points;
  end if;
  return new;
end $$;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_columns();
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text,
  receiver_name text not null,
  receiver_phone text not null,
  zipcode text not null,
  address1 text not null,
  address2 text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.addresses(user_id);

-- ───────── 상품 ─────────
create table public.categories (
  id serial primary key,
  parent_id integer references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  sort_order integer not null default 0,
  is_active boolean not null default true
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id integer references public.categories(id) on delete set null,
  name text not null,
  slug text unique,
  summary text,
  description text,                       -- 상세 설명(HTML)
  price integer not null check (price >= 0),          -- 정가
  sale_price integer check (sale_price >= 0),         -- 판매가(할인가)
  status text not null default 'draft'
    check (status in ('draft','active','soldout','hidden')),
  thumbnail_url text,
  image_urls text[] not null default '{}',
  size_chart jsonb,                       -- [{size:'S', chest:'', back:'', neck:'', weight:''}]
  -- 상품정보제공고시(의류): 소재, 색상, 치수, 제조자, 제조국, 세탁방법, 제조연월, 품질보증기준, AS책임자
  info_notice jsonb not null default '{}'::jsonb,
  shipping_fee integer not null default 3000 check (shipping_fee >= 0),
  is_new boolean not null default false,
  is_best boolean not null default false,
  sort_order integer not null default 0,
  view_count integer not null default 0,
  sales_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sale_price is null or sale_price <= price)
);
create index on public.products(category_id);
create index on public.products(status);
create trigger products_updated before update on public.products
  for each row execute function public.set_updated_at();

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size text,
  color text,
  sku text unique,
  extra_price integer not null default 0,
  stock integer not null default 0 check (stock >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0
);
create index on public.product_variants(product_id);

-- ───────── 장바구니 / 찜 ─────────
create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  unique (user_id, variant_id)
);

create table public.wishlists (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ───────── 쿠폰 / 적립금 ─────────
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text unique,                        -- 코드 입력형이면 사용, 발급형이면 null
  name text not null,
  discount_type text not null check (discount_type in ('amount','percent')),
  discount_value integer not null check (discount_value > 0),
  min_order_amount integer not null default 0,
  max_discount_amount integer,
  starts_at timestamptz,
  ends_at timestamptz,
  total_limit integer,
  is_active boolean not null default true,
  auto_issue_on_signup boolean not null default false,
  created_at timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100)
);

create table public.user_coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  issued_at timestamptz not null default now(),
  used_at timestamptz,
  order_id uuid,
  unique (user_id, coupon_id)
);

create table public.point_ledger (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null,                 -- +적립 / -사용
  reason text not null,
  order_id uuid,
  created_at timestamptz not null default now()
);
create index on public.point_ledger(user_id);

-- ───────── 주문 / 결제 ─────────
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,           -- 토스 orderId 로 사용
  user_id uuid references auth.users(id) on delete set null,   -- 비회원이면 null
  guest_password_hash text,                -- 비회원 주문조회용
  orderer_name text not null,
  orderer_phone text not null,
  orderer_email text,
  receiver_name text not null,
  receiver_phone text not null,
  zipcode text not null,
  address1 text not null,
  address2 text,
  delivery_memo text,
  subtotal integer not null,
  discount_amount integer not null default 0,
  coupon_id uuid references public.coupons(id),
  points_used integer not null default 0,
  shipping_fee integer not null default 0,
  total_amount integer not null check (total_amount >= 0),
  points_earned integer not null default 0,
  status text not null default 'pending'
    check (status in ('pending','paid','preparing','shipped','delivered',
                      'cancel_requested','cancelled','return_requested','returned','refunded','failed')),
  payment_method text,
  payment_key text unique,
  paid_at timestamptz,
  courier text,
  tracking_no text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  admin_memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.orders(user_id);
create index on public.orders(status);
create trigger orders_updated before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,              -- 주문 당시 스냅샷
  option_text text,
  unit_price integer not null,
  quantity integer not null check (quantity > 0),
  line_total integer not null,
  review_written boolean not null default false
);
create index on public.order_items(order_id);

create table public.payments (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_key text,
  event text not null,                     -- confirm / cancel / webhook
  status text,
  amount integer,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index on public.payments(order_id);

-- ───────── 리뷰 ─────────
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_item_id uuid unique references public.order_items(id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  content text not null,
  image_urls text[] not null default '{}',
  pet_info text,                           -- 예: 말티즈 3.2kg, S 착용
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.reviews(product_id);

-- ───────── 진열 / 설정 ─────────
create table public.banners (
  id serial primary key,
  title text,
  subtitle text,
  image_url text not null,
  link_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz
);

create table public.shop_settings (
  id smallint primary key default 1 check (id = 1),
  shop_name text not null default '루시',
  company_name text,                       -- 상호
  ceo_name text,                           -- 대표자
  business_no text,                        -- 사업자등록번호
  mail_order_no text,                      -- 통신판매업 신고번호
  address text,
  cs_phone text,
  cs_email text,
  cs_hours text,
  privacy_officer text,                    -- 개인정보보호책임자
  return_address text,
  free_shipping_threshold integer not null default 50000,
  extra_shipping_fee_jeju integer not null default 3000,
  point_rate numeric(4,2) not null default 1.00,   -- 결제금액의 % 적립
  updated_at timestamptz not null default now()
);
insert into public.shop_settings (id) values (1);

-- ───────── RLS ─────────
alter table public.profiles         enable row level security;
alter table public.addresses        enable row level security;
alter table public.categories       enable row level security;
alter table public.products         enable row level security;
alter table public.product_variants enable row level security;
alter table public.cart_items       enable row level security;
alter table public.wishlists        enable row level security;
alter table public.coupons          enable row level security;
alter table public.user_coupons     enable row level security;
alter table public.point_ledger     enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;
alter table public.payments         enable row level security;
alter table public.reviews          enable row level security;
alter table public.banners          enable row level security;
alter table public.shop_settings    enable row level security;

-- 회원 정보
create policy "own profile read"   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "own profile update" on public.profiles for update using (id = auth.uid() or public.is_admin());

create policy "own addresses" on public.addresses for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 공개 진열 데이터
create policy "public categories" on public.categories for select using (is_active or public.is_admin());
create policy "admin categories"  on public.categories for all using (public.is_admin()) with check (public.is_admin());

create policy "public products" on public.products for select
  using (status in ('active','soldout') or public.is_admin());
create policy "admin products"  on public.products for all using (public.is_admin()) with check (public.is_admin());

create policy "public variants" on public.product_variants for select using (
  public.is_admin() or exists (select 1 from public.products p
    where p.id = product_id and p.status in ('active','soldout')));
create policy "admin variants"  on public.product_variants for all using (public.is_admin()) with check (public.is_admin());

create policy "public banners" on public.banners for select using (
  public.is_admin() or (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())));
create policy "admin banners"  on public.banners for all using (public.is_admin()) with check (public.is_admin());

create policy "public settings" on public.shop_settings for select using (true);
create policy "admin settings"  on public.shop_settings for update using (public.is_admin()) with check (public.is_admin());

-- 장바구니 / 찜
create policy "own cart" on public.cart_items for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own wishlist" on public.wishlists for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 쿠폰 / 적립금 (발급·사용은 서버에서)
create policy "admin coupons" on public.coupons for all using (public.is_admin()) with check (public.is_admin());
create policy "own coupons read" on public.user_coupons for select using (user_id = auth.uid() or public.is_admin());
create policy "admin user coupons" on public.user_coupons for all using (public.is_admin()) with check (public.is_admin());
create policy "own points read" on public.point_ledger for select using (user_id = auth.uid() or public.is_admin());

-- 주문 (생성/변경은 서버에서, 회원은 조회만)
create policy "own orders read" on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy "admin orders update" on public.orders for update using (public.is_admin()) with check (public.is_admin());
create policy "own order items read" on public.order_items for select using (
  public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy "admin payments read" on public.payments for select using (public.is_admin());

-- 리뷰
create policy "public reviews" on public.reviews for select using (not is_hidden or user_id = auth.uid() or public.is_admin());
create policy "admin reviews" on public.reviews for update using (public.is_admin()) with check (public.is_admin());
create policy "own review delete" on public.reviews for delete using (user_id = auth.uid() or public.is_admin());

-- ───────── 기본 카테고리 ─────────
insert into public.categories (name, slug, sort_order) values
  ('티셔츠·맨투맨', 'tops', 1),
  ('니트·가디건', 'knit', 2),
  ('아우터·패딩', 'outer', 3),
  ('원피스', 'dress', 4),
  ('올인원·잠옷', 'allinone', 5),
  ('레인코트', 'raincoat', 6),
  ('액세서리', 'acc', 7);
