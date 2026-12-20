-- 가입 동의 기록, 가입 쿠폰 자동 발급, 보유 쿠폰 조회 허용
alter table public.profiles
  add column if not exists terms_agreed_at timestamptz,
  add column if not exists privacy_agreed_at timestamptz,
  add column if not exists marketing_agreed_at timestamptz,
  add column if not exists email text;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, name, phone, pet_name, pet_breed, marketing_agreed,
                               terms_agreed_at, privacy_agreed_at, marketing_agreed_at)
  values (new.id, new.email, m->>'name', m->>'phone', nullif(m->>'pet_name',''), nullif(m->>'pet_breed',''),
          coalesce((m->>'marketing_agreed')::boolean, false),
          case when (m->>'terms_agreed')::boolean then now() end,
          case when (m->>'privacy_agreed')::boolean then now() end,
          case when (m->>'marketing_agreed')::boolean then now() end);
  insert into public.user_coupons (user_id, coupon_id)
  select new.id, c.id from public.coupons c
  where c.auto_issue_on_signup and c.is_active and (c.ends_at is null or c.ends_at > now())
  on conflict do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.protect_profile_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.is_admin() and coalesce(auth.role(),'') <> 'service_role' then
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

create policy "own held coupons read" on public.coupons for select to authenticated
  using (exists (select 1 from public.user_coupons uc where uc.coupon_id = coupons.id and uc.user_id = (select auth.uid())));
