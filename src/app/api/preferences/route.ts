import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { setting?: string; value?: string };
    const setting = String(body.setting ?? "").trim();
    const rawValue = String(body.value ?? "").trim();
    const store = await cookies();

    if (setting === "text_size") {
      const next = rawValue === "large" ? "large" : "normal";
      store.set("sa_text_size", next, { path: "/", sameSite: "lax" });
    } else if (setting === "high_contrast") {
      const isHigh = rawValue === "1" || rawValue === "true" || rawValue === "high";
      store.set("sa_contrast", isHigh ? "high" : "normal", {
        path: "/",
        sameSite: "lax",
      });
    } else if (setting === "colorblind") {
      const isOn = rawValue === "1" || rawValue === "true" || rawValue === "on";
      store.set("sa_colorblind", isOn ? "on" : "off", {
        path: "/",
        sameSite: "lax",
      });
    } else if (setting === "tts") {
      const isOn = rawValue === "1" || rawValue === "true" || rawValue === "on";
      store.set("sa_tts", isOn ? "on" : "off", {
        path: "/",
        sameSite: "lax",
      });
    } else {
      return NextResponse.json(
        { ok: false, message: "Unsupported preference setting." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      text_size: store.get("sa_text_size")?.value === "large" ? "large" : "normal",
      high_contrast: store.get("sa_contrast")?.value === "high",
      colorblind: store.get("sa_colorblind")?.value === "on",
      tts: store.get("sa_tts")?.value === "on",
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request payload." },
      { status: 400 }
    );
  }
}
