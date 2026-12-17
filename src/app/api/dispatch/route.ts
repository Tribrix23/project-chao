import { NextResponse } from "next/server";
import { ensureSupabaseHydrated, syncStoreToSupabase } from "@/lib/db";
import { getAuthUser } from "@/lib/session";
import { assignRequest, dispatchFeed, DispatchError } from "@/lib/dispatch";

export async function GET() {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") return NextResponse.json({ ok: false, message: "Admin access required." }, { status: 401 });
  await ensureSupabaseHydrated(true);
  return NextResponse.json({ ok: true, ...dispatchFeed() });
}

export async function POST(request: Request) {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") return NextResponse.json({ ok: false, message: "Admin access required." }, { status: 401 });
  try {
    await ensureSupabaseHydrated();
    const body = await request.json();
    if (!Number.isInteger(body.request_id) || !Number.isInteger(body.staff_id) || !(body.expected_staff_id === null || Number.isInteger(body.expected_staff_id)) || typeof body.expected_status !== "string") throw new DispatchError("Invalid assignment details.");
    const staff = assignRequest(user.user_id, body.request_id, body.staff_id, body.expected_staff_id, body.expected_status);
    await syncStoreToSupabase();
    return NextResponse.json({ ok: true, message: `Request assigned to ${staff.full_name}.`, ...dispatchFeed() });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Unable to assign request." }, { status: error instanceof DispatchError ? error.status : 500 });
  }
}
