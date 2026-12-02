-- ============================================================================
-- schema-v14.sql — สื่อเรียนรู้ที่ ปภ.นราธิวาส อัปโหลดเอง (หน้า admin-upload → แท็บ "สื่อเรียนรู้" · แสดงบน learn.html)
-- รันใน Supabase: SQL Editor → New query → paste → Run (รันซ้ำได้ ปลอดภัย) · ต้องรัน v12 มาก่อน (ใช้รหัสผ่าน/token ชุดเดียวกัน)
--
--   • ใครก็อ่านรายการสื่อได้ (หน้า learn.html เป็นหน้าสาธารณะ)
--   • เพิ่มรายการได้เฉพาะผู้ที่ล็อกอิน admin-upload แล้ว (token จาก ffr_login)
--   • ตัวไฟล์อยู่ใน Storage bucket "learn-media" (สาธารณะ อ่านได้ทุกคน) อัปโหลดผ่าน Edge Function learn-upload
--     ซึ่งตรวจ token แล้วออก signed upload URL ให้ · ลบไฟล์และรายการก็ผ่านฟังก์ชันเดียวกัน
--     (Supabase ไม่ให้ลบไฟล์ใน storage ด้วย SQL ตรง ๆ จึงต้องมีฟังก์ชันที่ถือ service role)
-- ============================================================================

create table if not exists public.learn_media (
  id           bigint generated always as identity primary key,
  title        text not null check (length(trim(title)) between 2 and 200),
  description  text check (description is null or length(description) <= 1000),
  aud          text not null default 'both' check (aud in ('public', 'staff', 'both')),
  lesson_id    text check (lesson_id is null or lesson_id ~ '^[a-z]-[a-z0-9-]{2,40}$'),   -- id บทเรียนใน js/learn-lessons.js · null = แสดงในคลังสื่อเท่านั้น
  kind         text not null check (kind in ('image', 'pdf', 'video', 'file', 'link')),
  url          text not null check (url ~ '^https://' and length(url) <= 1000),
  storage_path text check (storage_path is null or storage_path ~ '^[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.[a-z0-9]{2,5}$'),  -- null = ลิงก์ภายนอก
  size_bytes   bigint check (size_bytes is null or size_bytes between 0 and 52428800),
  thumb        text check (thumb is null or (thumb ~ '^https://' and length(thumb) <= 1000)),
  credit       text check (credit is null or length(credit) <= 200),
  created_at   timestamptz not null default now()
);

alter table public.learn_media enable row level security;
drop policy if exists "learn_media read" on public.learn_media;
create policy "learn_media read" on public.learn_media for select to anon, authenticated using (true);
grant select on public.learn_media to anon, authenticated;

-- เพิ่มสื่อ 1 รายการ → id
create or replace function public.learn_media_add(p_token text, p_item jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not public._ffr_ok(p_token) then raise exception 'session expired, please log in again' using errcode = '28000'; end if;
  if jsonb_typeof(p_item) is distinct from 'object' then raise exception 'item must be an object'; end if;
  insert into public.learn_media (title, description, aud, lesson_id, kind, url, storage_path, size_bytes, thumb, credit)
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
    nullif(trim(coalesce(p_item->>'credit', '')), '')
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.learn_media_add(text, jsonb) from public;
grant execute on function public.learn_media_add(text, jsonb) to anon, authenticated;

-- Storage bucket สาธารณะ · จำกัดไฟล์ละ 50 MB (เพดานของแผนฟรี) และชนิดไฟล์ที่หน้าเว็บแสดงได้
-- อัปโหลดได้ผ่าน signed upload URL ที่ Edge Function learn-upload ออกให้เท่านั้น จึงไม่ต้องมี policy insert ให้ anon
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('learn-media', 'learn-media', true, 52428800, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'video/mp4', 'video/webm',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
