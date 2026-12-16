import { NextResponse } from "next/server";
import { ensureSupabaseHydrated, invalidateSupabaseCache } from "@/lib/db";
import { emitRealtimeEvent } from "@/lib/realtime";

function isAuthorizedWebhook(request: Request): boolean {
  const configuredSecret = process.env.SUPABASE_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) return true;

  const headerSecret = request.headers.get("x-webhook-secret")?.trim();
  const authHeader = request.headers.get("authorization")?.trim();
  const bearer = authHeader?.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  return headerSecret === configuredSecret || bearer === configuredSecret;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "/api/supabase/webhook",
    secretProtected: Boolean(process.env.SUPABASE_WEBHOOK_SECRET?.trim()),
    message: "Point your Supabase Database Webhook (POST) to this endpoint for realtime updates.",
  });
}

export async function POST(request: Request) {
  if (!isAuthorizedWebhook(request)) {
    return NextResponse.json({ ok: false, message: "Invalid webhook secret." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    type?: string;
    table?: string;
    schema?: string;
  };

  invalidateSupabaseCache();
  await ensureSupabaseHydrated(true);

  emitRealtimeEvent({
    source: "supabase-webhook",
    table: body.table ?? "database",
    eventType: body.type ?? "UPDATE",
  });

  return NextResponse.json({
    ok: true,
    hydrated: true,
    table: body.table ?? null,
    type: body.type ?? null,
  });
}
