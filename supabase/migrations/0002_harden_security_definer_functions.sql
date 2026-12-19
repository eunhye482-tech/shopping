-- 회원가입 트리거 함수는 API로 직접 호출 불가하게, 관리자 확인 함수는 API 비노출 스키마로 이동
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create schema if not exists private;
grant usage on schema private to anon, authenticated;
alter function public.is_admin() set schema private;
revoke execute on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;
create or replace function public.protect_profile_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.is_admin() and coalesce(auth.role(),'') <> 'service_role' then
    new.role := old.role;
    new.points := old.points;
  end if;
  return new;
end $$;
