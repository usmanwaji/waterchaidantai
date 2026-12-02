-- ============================================================================
-- schema-v16.sql — ติดดาว "เนื้อหาสำคัญ" ให้สื่อเรียนรู้ (admin-upload → แท็บสื่อเรียนรู้ · learn.html แสดงดาวและขึ้นก่อน)
-- รันใน Supabase: SQL Editor → New query → paste → Run (รันซ้ำได้ ปลอดภัย) · ต้องรัน v15 มาก่อน
-- ============================================================================

alter table public.learn_media add column if not exists starred boolean not null default false;

-- เหมือน v15 แต่รับ starred ด้วย
create or replace function public.learn_media_add(p_token text, p_item jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not public._ffr_ok(p_token) then raise exception 'session expired, please log in again' using errcode = '28000'; end if;
  if jsonb_typeof(p_item) is distinct from 'object' then raise exception 'item must be an object'; end if;
  insert into public.learn_media (title, description, aud, lesson_id, kind, url, storage_path, size_bytes, thumb, credit, starred)
  values (
    trim(p_item->>'title'),
    nullif(trim(coalesce(p_item->>'description', '')), ''),
    coalesce(p_item->>'aud', 'both'),
    nullif(p_item->>'lesson_id', ''),
    p_item->>'kind',
    p_item->>'url',
    nullif(p_item->>'storage_path', ''),
    (p_item->>'size_bytes')::bigint,
    nullif(p_item->>'thumb', ''),
    nullif(trim(coalesce(p_item->>'credit', '')), ''),
    coalesce((p_item->>'starred')::boolean, false)
  )
  returning id into v_id;
  return v_id;
end $$;

-- ติดดาว / เอาดาวออก จากรายการที่เผยแพร่แล้ว
create or replace function public.learn_media_set_star(p_token text, p_id bigint, p_starred boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public._ffr_ok(p_token) then raise exception 'session expired, please log in again' using errcode = '28000'; end if;
  update public.learn_media set starred = coalesce(p_starred, false) where id = p_id;
  if not found then raise exception 'media % not found', p_id; end if;
end $$;

revoke all on function public.learn_media_set_star(text, bigint, boolean) from public;
grant execute on function public.learn_media_set_star(text, bigint, boolean) to anon, authenticated;
