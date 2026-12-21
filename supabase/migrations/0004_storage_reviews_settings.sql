-- 사진 저장소, 리뷰 작성·적립, 쇼핑몰 설정 항목 추가

-- ───────── 쇼핑몰 설정 추가 항목 ─────────
alter table public.shop_settings
  add column if not exists courier text,                 -- 택배사
  add column if not exists return_fee integer,           -- 반품 배송비(편도)
  add column if not exists ship_days text,               -- 출고 안내 (예: 결제 후 1~3영업일)
  add column if not exists effective_date text,          -- 약관 시행일
  add column if not exists review_point_text integer not null default 500,
  add column if not exists review_point_photo integer not null default 1000,
  add column if not exists notice_bar text;              -- 상단 혜택 띠 문구

-- ───────── 내부 처리용 플래그: 서버 함수가 적립금을 바꿀 때 보호 트리거 통과 ─────────
create or replace function public.protect_profile_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.is_admin()
     and coalesce(auth.role(),'') <> 'service_role'
     and coalesce(current_setting('lucy.internal', true), '') <> 'on' then
    new.role := old.role;
    new.points := old.points;
    new.email := old.email;
    new.terms_agreed_at := old.terms_agreed_at;
    new.privacy_agreed_at := old.privacy_agreed_at;
  end if;
  if new.marketing_agreed is distinct from old.marketing_agreed then
    new.marketing_agreed_at := case when new.marketing_agreed then now() end;
  end if;
  return new;
end $$;

-- ───────── 사진 저장소 ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 10485760, array['image/jpeg','image/png','image/webp','image/gif']),
       ('reviews',  'reviews',  true, 5242880,  array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "admin manage product images" on storage.objects for all to authenticated
  using (bucket_id = 'products' and private.is_admin())
  with check (bucket_id = 'products' and private.is_admin());

create policy "member upload own review images" on storage.objects for insert to authenticated
  with check (bucket_id = 'reviews' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "member delete own review images" on storage.objects for delete to authenticated
  using (bucket_id = 'reviews' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_admin()));

-- ───────── 리뷰: 배송중·배송완료된 내 주문 상품에만 1회 작성 ─────────
create policy "member write review for own delivered item" on public.reviews for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and is_hidden = false
    and exists (
      select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
      where oi.id = reviews.order_item_id
        and oi.product_id = reviews.product_id
        and o.user_id = (select auth.uid())
        and o.status in ('shipped','delivered')
    )
  );

-- 리뷰 작성 시 적립금 자동 지급
create or replace function public.on_review_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pts integer;
begin
  update public.order_items set review_written = true where id = new.order_item_id;
  select case when coalesce(array_length(new.image_urls, 1), 0) > 0 then review_point_photo else review_point_text end
    into pts from public.shop_settings where id = 1;
  if coalesce(pts, 0) > 0 then
    perform set_config('lucy.internal', 'on', true);
    update public.profiles set points = points + pts where id = new.user_id;
    insert into public.point_ledger (user_id, amount, reason, order_id)
    select new.user_id, pts, case when coalesce(array_length(new.image_urls, 1), 0) > 0 then '포토 리뷰 적립' else '리뷰 적립' end, oi.order_id
    from public.order_items oi where oi.id = new.order_item_id;
    perform set_config('lucy.internal', 'off', true);
  end if;
  return new;
end $$;
revoke execute on function public.on_review_created() from public, anon, authenticated;
create trigger reviews_after_insert after insert on public.reviews
  for each row execute function public.on_review_created();

-- 성능: 외래키 인덱스
create index if not exists cart_items_variant_id_idx on public.cart_items(variant_id);
create index if not exists order_items_product_id_idx on public.order_items(product_id);
create index if not exists order_items_variant_id_idx on public.order_items(variant_id);
create index if not exists reviews_user_id_idx on public.reviews(user_id);
create index if not exists user_coupons_coupon_id_idx on public.user_coupons(coupon_id);
create index if not exists wishlists_product_id_idx on public.wishlists(product_id);
