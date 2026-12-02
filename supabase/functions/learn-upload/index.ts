// supabase/functions/learn-upload/index.ts
//
// อัปโหลดและลบไฟล์สื่อเรียนรู้ (admin-upload → แท็บ "สื่อเรียนรู้") · ต้องรัน supabase/schema-v15.sql ก่อน
// หน้าเว็บส่ง token ที่ได้จาก ffr_login มาด้วยทุกครั้ง ฟังก์ชันตรวจ token ก่อนทำอะไรเสมอ
//
//   POST { action: "sign",   token, type, size } → { path, token, url }   แล้วหน้าเว็บอัปโหลดตรงด้วย uploadToSignedUrl
//   POST { action: "remove", token, id }         → { ok: true }            ลบไฟล์ใน bucket และรายการใน learn_media
//   POST { action: "remove-orphan", token, path } → { ok: true }           ลบไฟล์ที่อัปโหลดแล้วแต่บันทึกรายการไม่สำเร็จ
//
// Deploy:
//   supabase functions deploy learn-upload --no-verify-jwt
// (SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY มีให้ใน Edge Function อยู่แล้ว ไม่ต้องตั้ง secret เพิ่ม)

import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "learn-media";
const MAX_BYTES = 50 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "application/pdf": "pdf", "video/mp4": "mp4", "video/webm": "webm",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};
// token อยู่ใน body ไม่ใช่ cookie จึงเปิดให้ทุก origin เรียกได้โดยไม่เสี่ยง CSRF
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply({ error: "method not allowed" }, 405);

  let body: { action?: string; token?: string; type?: string; size?: number; id?: number; path?: string };
  try {
    body = await req.json();
  } catch {
    return reply({ error: "bad json" }, 400);
  }

  const { data: ok, error: authErr } = await db.rpc("ffr_session_ok", { p_token: body.token ?? "" });
  if (authErr) return reply({ error: authErr.message }, 500);
  if (!ok) return reply({ error: "session expired, please log in again", code: "28000" }, 401);

  if (body.action === "sign") {
    const ext = EXT[body.type ?? ""];
    if (!ext) return reply({ error: "file type not allowed" }, 400);
    if (!(Number(body.size) > 0 && Number(body.size) <= MAX_BYTES)) return reply({ error: "file larger than 50 MB" }, 400);
    const now = new Date();
    const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.${ext}`;
    const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error) return reply({ error: error.message }, 500);
    const url = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    return reply({ path, token: data.token, url });
  }

  if (body.action === "remove") {
    const id = Number(body.id);
    if (!Number.isInteger(id)) return reply({ error: "id required" }, 400);
    const { data: row, error } = await db.from("learn_media").select("storage_path").eq("id", id).maybeSingle();
    if (error) return reply({ error: error.message }, 500);
    if (!row) return reply({ ok: true });
    if (row.storage_path) {
      const { error: rmErr } = await db.storage.from(BUCKET).remove([row.storage_path]);
      if (rmErr) return reply({ error: rmErr.message }, 500);
    }
    const { error: delErr } = await db.from("learn_media").delete().eq("id", id);
    if (delErr) return reply({ error: delErr.message }, 500);
    return reply({ ok: true });
  }

  if (body.action === "remove-orphan") {
    const path = String(body.path ?? "");
    if (!/^[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(path)) return reply({ error: "bad path" }, 400);
    const { count } = await db.from("learn_media").select("id", { count: "exact", head: true }).eq("storage_path", path);
    if (count) return reply({ error: "file is in use" }, 409);
    const { error } = await db.storage.from(BUCKET).remove([path]);
    if (error) return reply({ error: error.message }, 500);
    return reply({ ok: true });
  }

  return reply({ error: "unknown action" }, 400);
});
