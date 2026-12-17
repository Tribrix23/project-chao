import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/session";
import { isS3Configured, uploadToBucket } from "@/lib/s3";

const ALLOWED_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") {
    return NextResponse.json({ ok: false, message: "Admin access required." }, { status: 401 });
  }

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, message: "Choose an image file to upload." }, { status: 422 });
    }
    const ext = ALLOWED_TYPES.get(file.type);
    if (!ext) {
      return NextResponse.json({ ok: false, message: "Only JPG, PNG, WebP, or GIF images are allowed." }, { status: 422 });
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      return NextResponse.json({ ok: false, message: "Image must be under 5 MB." }, { status: 422 });
    }

    const baseName = (file.name || "product")
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "product";

    const filename = `${Date.now()}-${baseName}.${ext}`;
    const key = `products/${filename}`;
    const bytes = Buffer.from(await file.arrayBuffer());

    if (isS3Configured()) {
      const result = await uploadToBucket({
        key,
        body: bytes,
        contentType: file.type,
      });
      if (result.ok && result.url) {
        return NextResponse.json({ ok: true, url: result.url, key });
      }
    }

    if (!process.env.VERCEL) {
      try {
        const uploadDir = path.join(process.cwd(), "public", "uploads", "products");
        await fs.mkdir(uploadDir, { recursive: true });
        await fs.writeFile(path.join(uploadDir, filename), bytes);
        return NextResponse.json({ ok: true, url: `/uploads/products/${filename}`, key });
      } catch {
        // Fall through to inline data URL when filesystem is read-only.
      }
    }

    const dataUrl = `data:${file.type};base64,${bytes.toString("base64")}`;
    return NextResponse.json({ ok: true, url: dataUrl, key });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Could not upload image." },
      { status: 500 },
    );
  }
}
