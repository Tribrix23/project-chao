import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/session";
import { hydrateStoreFromSupabase, invalidateSupabaseCache, syncStoreToSupabase } from "@/lib/db";
import { isSupabaseConfigured, supabaseFetch } from "@/lib/supabase";

export async function GET() {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") {
    return NextResponse.json({ ok: false, message: "Admin access required." }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, connected: false, message: "SUPABASE_URL or SUPABASE_SECRET_KEY is missing." }, { status: 503 });
  }
  const probe = await supabaseFetch("store_snapshots?select=id,updated_at&limit=1");
  return NextResponse.json({
    ok: probe.ok,
    connected: probe.ok,
    status: probe.status,
    message: probe.ok ? "Connected to Supabase." : probe.error,
  }, { status: probe.ok ? 200 : 502 });
}

export async function POST(request: Request) {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") {
    return NextResponse.json({ ok: false, message: "Admin access required." }, { status: 401 });
  }
  const body = await request.json().catch(() => ({})) as { action?: string };
  if (body.action === "pull") {
    invalidateSupabaseCache();
    const ok = await hydrateStoreFromSupabase();
    return NextResponse.json({ ok, message: ok ? "Loaded store snapshot from Supabase and invalidated cache." : "No snapshot found in Supabase." });
  }
  if (body.action === "invalidate") {
    invalidateSupabaseCache();
    return NextResponse.json({ ok: true, message: "Cache invalidated." });
  }
  const synced = await syncStoreToSupabase();
  return NextResponse.json({ ok: synced.ok, message: synced.ok ? "Synced store snapshot to Supabase." : synced.error }, { status: synced.ok ? 200 : 502 });
}
