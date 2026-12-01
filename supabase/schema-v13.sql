-- ============================================================================
-- schema-v13.sql — ป๊อปอัพประกาศหน้าเว็บ ที่เจ้าหน้าที่อัปโหลดรูปเองได้
-- รันใน Supabase: SQL Editor → New query → paste → Run (รันซ้ำได้ ปลอดภัย)
-- ต้องรัน schema-v12.sql มาก่อน (ใช้รหัสผ่าน/token ชุดเดียวกับหน้า admin-upload: _ffr_ok)
--
-- การทำงาน
--   • admin-upload.html#popup: ใส่รหัส → เลือกรูป (หลายรูปได้ ปัดซ้ายดูต่อ) → ตั้งช่วงวันเวลาที่แสดง
--     และจำนวนครั้งต่อวันต่อคน → เผยแพร่
--   • ทุกหน้าเว็บ (js/announce.js) เรียก popup_current() ได้ป๊อปอัพที่อยู่ในช่วงเวลา แล้วนับครั้งในเครื่องผู้ชมเอง
--   • รูปเก็บใน Storage bucket "popups" (อ่านได้ทุกคน)
--
-- สิทธิ์อัปโหลดรูป
--   Storage ตรวจ token ของเราเองไม่ได้ จึงใช้ "ตั๋ว": popup_upload_paths() ตรวจ token แล้วออกชื่อไฟล์สุ่ม
--   อายุ 15 นาที policy ของ bucket ยอมให้อัปโหลด (หรือลบ) เฉพาะชื่อไฟล์ที่มีตั๋วอยู่เท่านั้น
--   คนไม่มีรหัสจึงเขียน/ลบไฟล์ใน bucket ไม่ได้ แม้จะมี anon key ที่อยู่ในโค้ดหน้าเว็บ
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. ป๊อปอัพ — อ่านผ่าน popup_current() (สาธารณะ) / popup_list() (ต้องมี token) เท่านั้น
create table if not exists public.popups (
  id         bigint generated always as identity primary key,
  title      text not null,                 -- หัวข้อ · ใช้เป็นคำบรรยายรูปให้โปรแกรมอ่านหน้าจอ
  images     jsonb not null,                -- [{"path":"p/20261201-<hex>.webp","w":1122,"h":1402}, ...] เรียงตามลำดับที่แสดง
  start_at   timestamptz not null,
  end_at     timestamptz not null,
  per_day    int not null default 1,        -- แสดงได้กี่ครั้งต่อวันต่อคน (นับในเครื่องผู้ชม ตามวันเวลาไทย)
  active     boolean not null default true, -- ปิดชั่วคราวได้โดยไม่ต้องลบ
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint popups_time_ck check (end_at > start_at),
  constraint popups_per_day_ck check (per_day between 1 and 10)
);
alter table public.popups enable row level security;
create index if not exists popups_window_idx on public.popups(end_at) where active;

-- 2. ตั๋วอัปโหลด/ลบไฟล์ (อายุสั้น) — ไม่มี policy อ่านตรงไม่ได้
create table if not exists public.popup_file_tickets (
  path       text not null,
  kind       text not null check (kind in ('put', 'del')),
  expires_at timestamptz not null,
  primary key (path, kind)
);
alter table public.popup_file_tickets enable row level security;

-- 3. Storage bucket (อ่านได้ทุกคน · รูปไม่เกิน 5 MB · เฉพาะ webp/jpeg/png)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('popups', 'popups', true, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ใช้ใน policy ของ storage.objects (policy รันด้วยสิทธิ์ anon จึงต้องเป็น security definer)
create or replace function public._popup_ticket_ok(p_name text, p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.popup_file_tickets
                 where path = p_name and kind = p_kind and expires_at > now());
$$;
revoke all on function public._popup_ticket_ok(text, text) from public;
grant execute on function public._popup_ticket_ok(text, text) to anon, authenticated;

drop policy if exists popups_read on storage.objects;
create policy popups_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'popups');
drop policy if exists popups_put on storage.objects;
create policy popups_put on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'popups' and public._popup_ticket_ok(name, 'put'));
drop policy if exists popups_del on storage.objects;
create policy popups_del on storage.objects for delete to anon, authenticated
  using (bucket_id = 'popups' and public._popup_ticket_ok(name, 'del'));

create or replace function public._popup_need_token(p_token text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public._ffr_ok(p_token) then raise exception 'session expired, please log in again' using errcode = '28000'; end if;
end $$;
revoke all on function public._popup_need_token(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- ขอชื่อไฟล์สำหรับอัปโหลด: p_exts = ['webp','webp',...] ได้ชื่อไฟล์สุ่มกลับมาตามลำดับ
-- ---------------------------------------------------------------------------
create or replace function public.popup_upload_paths(p_token text, p_exts text[])
returns text[] language plpgsql security definer set search_path = public, extensions as $$
declare v_paths text[] := '{}'; v_ext text; v_path text;
begin
  perform public._popup_need_token(p_token);
  if coalesce(array_length(p_exts, 1), 0) not between 1 and 10 then raise exception 'images must be 1-10'; end if;
  delete from public.popup_file_tickets where expires_at < now();
  foreach v_ext in array p_exts loop
    if v_ext not in ('webp', 'jpg', 'png') then raise exception 'unsupported image type %', v_ext; end if;
    v_path := 'p/' || to_char(now() at time zone 'Asia/Bangkok', 'YYYYMMDD') || '-' ||
              encode(gen_random_bytes(16), 'hex') || '.' || v_ext;
    insert into public.popup_file_tickets(path, kind, expires_at) values (v_path, 'put', now() + interval '15 minutes');
    v_paths := v_paths || v_path;
  end loop;
  return v_paths;
end $$;

-- ตรวจรูปแบบ images และไฟล์ต้องอัปโหลดแล้วจริง
create or replace function public._popup_check_images(p_images jsonb)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_n int;
begin
  if jsonb_typeof(p_images) is distinct from 'array' then raise exception 'images must be an array'; end if;
  v_n := jsonb_array_length(p_images);
  if v_n not between 1 and 10 then raise exception 'images must be 1-10'; end if;
  if exists (select 1 from jsonb_array_elements(p_images) i
             where case
               when jsonb_typeof(i) <> 'object' then true
               when jsonb_typeof(i->'path') <> 'string' or jsonb_typeof(i->'w') <> 'number' or jsonb_typeof(i->'h') <> 'number' then true
               else (i->>'path') !~ '^p/[0-9]{8}-[0-9a-f]{32}\.(webp|jpg|png)$'
                    or (i->>'w')::float8 not between 1 and 10000 or (i->>'h')::float8 not between 1 and 10000
             end) then
    raise exception 'every image must be {path, w, h}';
  end if;
  if exists (select 1 from jsonb_array_elements(p_images) i
             where not exists (select 1 from storage.objects o where o.bucket_id = 'popups' and o.name = i->>'path')) then
    raise exception 'image file not uploaded';
  end if;
end $$;
revoke all on function public._popup_check_images(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- สร้าง / แก้ไข (แก้ได้ทุกอย่างยกเว้นรูป — จะเปลี่ยนรูปให้ลบแล้วสร้างใหม่)
-- ---------------------------------------------------------------------------
create or replace function public.popup_create(p_token text, p_title text, p_images jsonb,
  p_start timestamptz, p_end timestamptz, p_per_day int, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform public._popup_need_token(p_token);
  if length(trim(coalesce(p_title, ''))) < 2 then raise exception 'title is required'; end if;
  perform public._popup_check_images(p_images);
  insert into public.popups(title, images, start_at, end_at, per_day, note)
  values (left(trim(p_title), 300), p_images, p_start, p_end, p_per_day, left(p_note, 500))
  returning id into v_id;
  delete from public.popup_file_tickets t
   where t.kind = 'put' and t.path in (select i->>'path' from jsonb_array_elements(p_images) i);
  return v_id;
end $$;

create or replace function public.popup_update(p_token text, p_id bigint, p_title text,
  p_start timestamptz, p_end timestamptz, p_per_day int, p_active boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._popup_need_token(p_token);
  if length(trim(coalesce(p_title, ''))) < 2 then raise exception 'title is required'; end if;
  update public.popups set title = left(trim(p_title), 300), start_at = p_start, end_at = p_end,
    per_day = p_per_day, active = coalesce(p_active, active), note = left(p_note, 500), updated_at = now()
  where id = p_id;
  if not found then raise exception 'popup % not found', p_id; end if;
end $$;

create or replace function public.popup_set_active(p_token text, p_id bigint, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._popup_need_token(p_token);
  update public.popups set active = p_active, updated_at = now() where id = p_id;
  if not found then raise exception 'popup % not found', p_id; end if;
end $$;

-- ลบ → คืนชื่อไฟล์รูป พร้อมตั๋วลบอายุ 15 นาที ให้หน้าเว็บสั่งลบไฟล์ใน Storage ต่อ
-- (Supabase ไม่ให้ลบแถว storage.objects ตรงจาก SQL ต้องลบผ่าน Storage API)
create or replace function public.popup_delete(p_token text, p_id bigint)
returns text[] language plpgsql security definer set search_path = public as $$
declare v_images jsonb; v_paths text[];
begin
  perform public._popup_need_token(p_token);
  delete from public.popups where id = p_id returning images into v_images;
  if v_images is null then raise exception 'popup % not found', p_id; end if;
  select array_agg(i->>'path') into v_paths from jsonb_array_elements(v_images) i;
  insert into public.popup_file_tickets(path, kind, expires_at)
  select unnest(v_paths), 'del', now() + interval '15 minutes'
  on conflict (path, kind) do update set expires_at = excluded.expires_at;
  return v_paths;
end $$;

create or replace function public.popup_list(p_token text)
returns table(id bigint, title text, images jsonb, start_at timestamptz, end_at timestamptz,
              per_day int, active boolean, note text, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._popup_need_token(p_token);
  return query
    select p.id, p.title, p.images, p.start_at, p.end_at, p.per_day, p.active, p.note, p.created_at, p.updated_at
    from public.popups p
    order by p.start_at desc, p.id desc
    limit 100;
end $$;

-- ---------------------------------------------------------------------------
-- สาธารณะ: ป๊อปอัพที่ต้องแสดงตอนนี้ (js/announce.js เรียกแบบ GET /rest/v1/rpc/popup_current)
-- ---------------------------------------------------------------------------
create or replace function public.popup_current()
returns table(id bigint, title text, images jsonb, end_at timestamptz, per_day int)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, p.images, p.end_at, p.per_day
  from public.popups p
  where p.active and p.start_at <= now() and p.end_at > now()
  order by p.start_at desc, p.id desc
  limit 5;
$$;

grant execute on function public.popup_upload_paths(text, text[]) to anon, authenticated;
grant execute on function public.popup_create(text, text, jsonb, timestamptz, timestamptz, int, text) to anon, authenticated;
grant execute on function public.popup_update(text, bigint, text, timestamptz, timestamptz, int, boolean, text) to anon, authenticated;
grant execute on function public.popup_set_active(text, bigint, boolean) to anon, authenticated;
grant execute on function public.popup_delete(text, bigint) to anon, authenticated;
grant execute on function public.popup_list(text) to anon, authenticated;
grant execute on function public.popup_current() to anon, authenticated;
