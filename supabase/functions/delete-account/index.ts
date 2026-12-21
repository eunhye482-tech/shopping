// 회원 탈퇴: 로그인한 본인 계정만 삭제한다.
// 주문 기록은 전자상거래법 보관 의무 때문에 남고(user_id 만 비워짐), 회원 정보·배송지·찜·쿠폰·적립금·리뷰는 함께 삭제된다.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://eunhye482-tech.github.io"];

function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user }, error } = await admin.auth.getUser(token);
  if (error || !user) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers });

  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role === "admin") {
    return new Response(JSON.stringify({ error: "admin_account" }), { status: 400, headers });
  }

  // 진행 중인 주문이 있으면 끝난 뒤에 탈퇴
  const { count } = await admin.from("orders").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).in("status", ["paid", "preparing", "shipped", "cancel_requested", "return_requested"]);
  if ((count ?? 0) > 0) return new Response(JSON.stringify({ error: "open_orders" }), { status: 409, headers });

  // 리뷰 사진 삭제
  const { data: files } = await admin.storage.from("reviews").list(user.id, { limit: 1000 });
  if (files?.length) await admin.storage.from("reviews").remove(files.map((f) => `${user.id}/${f.name}`));

  const { error: delErr } = await admin.auth.admin.deleteUser(user.id);
  if (delErr) return new Response(JSON.stringify({ error: "delete_failed" }), { status: 500, headers });
  return new Response(JSON.stringify({ ok: true }), { headers });
});
