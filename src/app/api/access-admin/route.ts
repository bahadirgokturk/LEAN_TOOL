import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAccessRoleAdmin, hasGembaRole, withGembaRole } from "@/lib/supabase/access-role-admin";
import { z } from "zod";

const changeSchema = z.union([
  z.object({ userId: z.string().uuid(), approved: z.boolean() }).strict(),
  z.object({ userId: z.string().uuid(), gembaAdmin: z.boolean() }).strict(),
]);

async function adminClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const roles = Array.isArray(user?.app_metadata?.roles) ? user.app_metadata.roles : [];
  return { supabase, user, isAdmin: roles.includes("lean_tool_access_admin") };
}

export async function GET() {
  const { supabase, user, isAdmin } = await adminClient();
  if (!user) return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Bu işlem için yönetici yetkisi gerekir." }, { status: 403 });
  const { data, error } = await supabase
    .from("lean_tool_access_requests")
    .select("user_id,email,approved,requested_at,approved_at")
    .order("requested_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Kullanıcılar alınamadı." }, { status: 500 });
  const roleAdmin = createAccessRoleAdmin();
  const rows = [];
  // Bound concurrency; failure to read a role must not appear as "not admin".
  for (let index = 0; index < (data?.length ?? 0); index += 10) {
    rows.push(...await Promise.all(data!.slice(index, index + 10).map(async item => {
      let gembaAdmin: boolean | null = null;
      if (roleAdmin) {
        try {
          const result = await roleAdmin.getUserById(item.user_id);
          if (!result.error && result.data.user) gembaAdmin = hasGembaRole(result.data.user.app_metadata);
        } catch { /* Existing approval controls remain usable. */ }
      }
      return { ...item, gembaAdmin };
    })));
  }
  return NextResponse.json(rows);
}

export async function PATCH(request: Request) {
  const { supabase, user, isAdmin } = await adminClient();
  if (!user) return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Bu işlem için yönetici yetkisi gerekir." }, { status: 403 });
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Geçersiz istek kaynağı." }, { status: 403 });
  }
  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  const body = parsed.data;
  if ("gembaAdmin" in body) {
    const roleAdmin = createAccessRoleAdmin();
    if (!roleAdmin) return NextResponse.json({ error: "Gemba yetki yönetimi sunucuda yapılandırılmamış." }, { status: 503 });
    const target = await supabase.from("lean_tool_access_requests").select("approved").eq("user_id", body.userId).maybeSingle();
    if (target.error) return NextResponse.json({ error: "Kullanıcı kontrol edilemedi." }, { status: 500 });
    if (!target.data) return NextResponse.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
    if (body.gembaAdmin && !target.data.approved) return NextResponse.json({ error: "Önce Yalın Tool erişimini onaylayın." }, { status: 409 });
    try {
      const current = await roleAdmin.getUserById(body.userId);
      if (current.error || !current.data.user) return NextResponse.json({ error: "Hesap bilgisi alınamadı." }, { status: 502 });
      const result = await roleAdmin.updateUserById(body.userId, {
        app_metadata: withGembaRole(current.data.user.app_metadata, body.gembaAdmin),
      });
      if (result.error) return NextResponse.json({ error: "Gemba yetkisi değiştirilemedi." }, { status: 502 });
      return NextResponse.json({ ok: true });
    } catch {
      return NextResponse.json({ error: "Gemba yetkisi değiştirilemedi. Tekrar deneyin." }, { status: 502 });
    }
  }
  const { error } = await supabase.from("lean_tool_access_requests")
    .update({ approved: body.approved }).eq("user_id", body.userId);
  if (error) return NextResponse.json({ error: "Onay durumu değiştirilemedi." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
