import { NextResponse } from "next/server";
import { createStaffHelpRequest } from "@/lib/repositories";
import { ensureKioskToken } from "@/lib/session";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      service_point_id?: number;
      topic?: string;
      customer_note?: string;
    };

    const sessionToken = await ensureKioskToken();
    const result = createStaffHelpRequest(
      sessionToken,
      Number(body.service_point_id ?? 0),
      String(body.topic ?? ""),
      body.customer_note ?? null
    );

    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Could not submit your help call." },
      { status: 500 }
    );
  }
}
