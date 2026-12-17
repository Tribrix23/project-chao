import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/session";
import { getStore, addAuditLog, ensureSupabaseHydrated, syncStoreToSupabase } from "@/lib/db";
import { emptyLayout, validateLayout } from "@/lib/store-layout";
import { dispatchFeed, DispatchError, updateStaffPresence } from "@/lib/dispatch";

export async function GET() {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ ok: false, message: "Please sign in." }, { status: 401 });
  await ensureSupabaseHydrated();
  return NextResponse.json({ ok: true, layout: getStore().layout ?? emptyLayout() });
}

export async function POST(request: Request) {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") return NextResponse.json({ ok: false, message: "Admin access required." }, { status: 401 });
  try {
    await ensureSupabaseHydrated();
    const raw = await request.text();
    if (raw.length > 500000) throw new DispatchError("The map is too large.");
    const body = JSON.parse(raw);
    const store = getStore();
    if (body.action === "save") {
      let layout;
      try { layout = validateLayout(body.layout); } catch (problem) { throw new DispatchError(problem instanceof Error ? problem.message : "Invalid map."); }
      if (layout.revision !== (store.layout?.revision ?? 0)) throw new DispatchError("The map changed in another session. Reload before saving your changes.", 409);
      layout.revision++;
      store.layout = layout;
      addAuditLog({ user_id: user.user_id, action: "Update Store Map", entity_type: "Map", entity_id: layout.revision, details: `Saved ${layout.areas.length} areas and ${layout.paths.length} walkable connections.` });
    } else if (body.action === "place_staff") {
      if (!Number.isInteger(body.user_id) || typeof body.area_id !== "string") throw new DispatchError("Choose a staff member and a mapped area.");
      updateStaffPresence(body.user_id, 0, "", String(body.availability ?? ""), body.area_id, user.user_id);
    } else throw new DispatchError("Unknown map action.");
    await syncStoreToSupabase();
    return NextResponse.json({ ok: true, ...dispatchFeed() });
  } catch (problem) {
    return NextResponse.json({ ok: false, message: problem instanceof Error ? problem.message : "Could not save the map." }, { status: problem instanceof DispatchError ? problem.status : 500 });
  }
}
