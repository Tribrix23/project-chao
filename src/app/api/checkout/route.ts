import { NextResponse } from "next/server";
import { ensureSupabaseHydrated, syncStoreToSupabase } from "@/lib/db";
import { autoAssignPendingRequests } from "@/lib/dispatch";
import { submitAssistanceRequest } from "@/lib/repositories";
import { ensureKioskToken, getBasketMap, setBasketMap } from "@/lib/session";

export async function POST(req: Request) {
  try {
    await ensureSupabaseHydrated();
    const body = (await req.json()) as {
      service_point_id?: number;
      submission_token?: string;
      customer_name?: string;
      customer_note?: string;
    };

    const sessionToken = await ensureKioskToken();
    const basketMap = await getBasketMap();

    const result = submitAssistanceRequest({
      sessionToken,
      basketMap,
      servicePointId: Number(body.service_point_id ?? 0),
      submissionToken: String(body.submission_token ?? ""),
      customerName: body.customer_name ?? null,
      customerNote: body.customer_note ?? null,
    });

    if (result.ok) {
      autoAssignPendingRequests();
      await syncStoreToSupabase();
      await setBasketMap({});
      return NextResponse.json(result, { status: 200 });
    }
    return NextResponse.json(result, { status: 422 });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Unable to submit your request right now." },
      { status: 500 }
    );
  }
}
