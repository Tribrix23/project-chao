import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import {
  addAuditLog,
  deleteUserFromSupabase,
  ensureSupabaseHydrated,
  getStore,
  manilaDaysAgoDate,
  nowManilaSql,
  todayManilaDate,
  upsertProductToSupabase,
  upsertUserToSupabase,
} from "@/lib/db";
import { getAuthUser } from "@/lib/session";

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: Request) {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const dateFrom = searchParams.get("from") || manilaDaysAgoDate(30);
  const dateTo = searchParams.get("to") || todayManilaDate();
  const fromDt = `${dateFrom} 00:00:00`;
  const toDt = `${dateTo} 23:59:59`;

  const store = getStore();
  const prodMap = new Map(store.products.map((p) => [p.product_id, p]));
  const staffMap = new Map(store.users.map((u) => [u.user_id, u.full_name]));
  const mlByReq = new Map<number, string>();
  for (const m of [...store.ml_records].sort((a, b) => a.ml_record_id - b.ml_record_id)) {
    mlByReq.set(m.request_id, m.priority_class);
  }

  const rows = store.requests
    .filter((r) => r.submitted_at >= fromDt && r.submitted_at <= toDt)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));

  addAuditLog({
    user_id: user.user_id,
    action: "Export Report",
    entity_type: "Report",
    entity_id: null,
    details: `Exported CSV operational report (${dateFrom} to ${dateTo}, ${rows.length} rows).`,
  });

  const header = [
    "Request Code",
    "Status",
    "Priority",
    "Primary Product",
    "Floor",
    "Handover Location",
    "Items",
    "Assigned Staff",
    "Submitted At",
    "Delivered At",
  ].join(",");

  const lines = rows.map((r) => {
    const prod = prodMap.get(r.product_id);
    return [
      csvEscape(r.request_code),
      csvEscape(r.status),
      csvEscape(mlByReq.get(r.request_id) ?? "Normal"),
      csvEscape(prod?.product_name ?? ""),
      csvEscape(prod?.floor_label ?? ""),
      csvEscape(r.handover_location),
      csvEscape(r.quantity),
      csvEscape(r.assigned_staff_id ? (staffMap.get(r.assigned_staff_id) ?? "Unassigned") : "Unassigned"),
      csvEscape(r.submitted_at),
      csvEscape(r.delivered_at ?? ""),
    ].join(",");
  });

  const csvBody = [header, ...lines].join("\r\n");

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=UTF-8",
      "Content-Disposition": `attachment; filename="smartassist-report-${dateFrom}-to-${dateTo}.csv"`,
    },
  });
}

export async function POST(req: Request) {
  const user = await getAuthUser();
  if (!user || user.role !== "Administrator") {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  try {
    await ensureSupabaseHydrated();
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? "").trim();
    const store = getStore();

    if (action === "update_product") {
      const pid = Number(body.product_id ?? 0);
      const baseStock = Math.max(0, Number(body.stock_quantity ?? 0));
      const addStock = Math.max(0, Number(body.add_stock ?? 0));
      const stock = baseStock + addStock;
      const floorNum = Math.max(1, Math.min(5, Number(body.floor_number ?? 1)));
      const section = String(body.section ?? "").trim();
      const aisle = String(body.aisle ?? "").trim();
      const shelf = String(body.shelf_height ?? "").trim();

      const prod = store.products.find((p) => p.product_id === pid);
      if (!prod) {
        return NextResponse.json({ ok: false, message: "Product not found." }, { status: 404 });
      }
      if (![baseStock, addStock, floorNum].every(Number.isFinite) || !Number.isInteger(baseStock) || !Number.isInteger(addStock) || !Number.isInteger(floorNum) || !section || !aisle || !shelf) {
        return NextResponse.json({ ok: false, message: "Use whole-number stock and a valid floor, section, aisle, and shelf." }, { status: 422 });
      }
      const thresh = Math.max(1, prod.low_stock_threshold);
      prod.stock_quantity = stock;
      prod.availability_status =
        stock <= 0 ? "Out of Stock" : stock <= thresh ? "Low Stock" : "Available";
      prod.floor_number = floorNum;
      prod.floor_label = `Floor ${floorNum}`;
      prod.section = section;
      prod.aisle = aisle;
      prod.shelf_height = shelf;
      if (typeof body.image_path === "string") {
        const nextImg = body.image_path.trim();
        prod.image_path = nextImg || null;
      }
      const upserted = await upsertProductToSupabase(prod);
      if (!upserted.ok) {
        return NextResponse.json({ ok: false, message: upserted.error ?? "Could not save product to Supabase." }, { status: 502 });
      }

      addAuditLog({
        user_id: user.user_id,
        action: "Update Product",
        entity_type: "Product",
        entity_id: pid,
        details: `Updated product #${pid} (${prod.product_name}): stock=${stock}${
          addStock > 0 ? ` (+${addStock} added)` : ""
        }, ${prod.floor_label}, ${section}, ${aisle}`,
      });

      return NextResponse.json({
        ok: true,
        message:
          addStock > 0
            ? `Added +${addStock} stock to ${prod.product_name} (New stock: ${stock}).`
            : `Updated product #${pid} location & stock.`,
      });
    }

    if (action === "add_product") {
      const name = String(body.product_name ?? "").trim();
      const brand = String(body.brand ?? "").trim();
      const catSlug = String(body.category_slug ?? "pantry").trim();
      const price = Math.max(1, Number(body.price ?? 0));
      const stock = Math.max(0, Number(body.stock_quantity ?? 0));
      const floorNum = Math.max(1, Math.min(5, Number(body.floor_number ?? 1)));
      const section = String(body.section ?? "").trim() || "General";
      const aisle = String(body.aisle ?? "").trim() || "Aisle 1";
      const shelf = String(body.shelf_height ?? "").trim() || "Middle Shelf";
      const imagePath = typeof body.image_path === "string" && body.image_path.trim() ? body.image_path.trim() : null;

      if (!name || !Number.isFinite(price) || !Number.isInteger(stock) || !Number.isInteger(floorNum)) {
        return NextResponse.json(
          { ok: false, message: "Product name is required." },
          { status: 422 }
        );
      }

      const catRow = store.categories.find((c) => c.slug === catSlug);
      const newPid = store.nextIds.product_id++;
      const sku = `SA-${Math.floor(10000 + Math.random() * 89999)}`;
      const avail = stock <= 0 ? "Out of Stock" : stock <= 5 ? "Low Stock" : "Available";

      const newProduct = {
        product_id: newPid,
        sku,
        product_name: name,
        category: catRow?.name ?? "Pantry",
        category_slug: catSlug,
        category_id: catRow?.id ?? 1,
        brand: brand || null,
        description: "",
        price,
        stock_quantity: stock,
        low_stock_threshold: 5,
        availability_status: avail,
        floor_number: floorNum,
        floor_label: `Floor ${floorNum}`,
        section,
        aisle,
        shelf_height: shelf,
        bin_location: null,
        location_note: null,
        image_path: imagePath,
        is_active: 1,
      };
      store.products.push(newProduct);
      const upserted = await upsertProductToSupabase(newProduct);
      if (!upserted.ok) {
        store.products.pop();
        return NextResponse.json({ ok: false, message: upserted.error ?? "Could not save product to Supabase." }, { status: 502 });
      }

      addAuditLog({
        user_id: user.user_id,
        action: "Add Product",
        entity_type: "Product",
        entity_id: newPid,
        details: `Added new product '${name}' (Stock: ${stock}, Floor ${floorNum}).`,
      });

      return NextResponse.json({
        ok: true,
        message: `Added '${name}' to the catalog.`,
      });
    }

    if (action === "add_staff") {
      const username = String(body.username ?? "").trim();
      const fullName = String(body.full_name ?? "").trim();
      const email = String(body.email ?? "").trim();
      const contact = String(body.contact_number ?? "").trim();
      const password = String(body.password ?? "");
      const idempotencyKey = typeof body.idempotency_key === "string" ? body.idempotency_key.trim().slice(0, 120) : "";

      if (idempotencyKey) {
        const existing = store.users.find((u) => u.idempotency_key === idempotencyKey);
        if (existing) {
          return NextResponse.json({
            ok: true,
            duplicate: true,
            message: `Staff account '${existing.username}' already created.`,
          });
        }
      }

      if (!username || !fullName || password.length < 6) {
        return NextResponse.json(
          {
            ok: false,
            message: "Username, full name, and a password (min 6 chars) are required.",
          },
          { status: 422 }
        );
      }

      if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        return NextResponse.json(
          { ok: false, message: `Username '${username}' is already taken.` },
          { status: 422 }
        );
      }

      const hash = await bcrypt.hash(password, 10);
      const now = nowManilaSql();
      const newUid = store.nextIds.user_id++;
      const newUser = {
        user_id: newUid,
        username,
        password_hash: hash,
        full_name: fullName,
        email: email || null,
        contact_number: contact || null,
        role: "Staff",
        is_active: 1,
        created_at: now,
        idempotency_key: idempotencyKey || null,
      };
      store.users.push(newUser);
      void upsertUserToSupabase(newUser);

      addAuditLog({
        user_id: user.user_id,
        action: "Create Staff Account",
        entity_type: "User",
        entity_id: newUid,
        details: `Created Staff account '${username}' (${fullName}).`,
      });

      return NextResponse.json({
        ok: true,
        message: `Created staff account '${username}'.`,
      });
    }

    if (action === "toggle_staff") {
      const targetUid = Number(body.user_id ?? 0);
      const newActive = Number(body.is_active ?? 0) === 1 ? 1 : 0;
      const target = store.users.find(
        (u) => u.user_id === targetUid && u.role === "Staff"
      );
      if (!target) return NextResponse.json({ ok: false, message: "Staff account not found." }, { status: 404 });
      if (newActive === 0 && store.requests.some((request) => request.assigned_staff_id === targetUid && !["Delivered", "Cancelled"].includes(request.status))) {
        return NextResponse.json({ ok: false, message: "This staff member has active assignments. Reassign or complete their requests before disabling the account." }, { status: 409 });
      }
      target.is_active = newActive;
      if (newActive === 0) target.availability = "Offline";
      void upsertUserToSupabase(target);

      addAuditLog({
        user_id: user.user_id,
        action: "Toggle Staff Status",
        entity_type: "User",
        entity_id: targetUid,
        details: `Set staff account #${targetUid} active=${newActive}.`,
      });
      return NextResponse.json({
        ok: true,
        message: "Staff account status updated.",
      });
    }

    if (action === "update_staff") {
      const targetUid = Number(body.user_id ?? 0);
      const target = store.users.find((u) => u.user_id === targetUid && u.role === "Staff");
      if (!target) return NextResponse.json({ ok: false, message: "Staff account not found." }, { status: 404 });

      const fullName = String(body.full_name ?? "").trim();
      const email = String(body.email ?? "").trim();
      const contact = String(body.contact_number ?? "").trim();
      const password = String(body.password ?? "");

      if (!fullName) {
        return NextResponse.json({ ok: false, message: "Full name is required." }, { status: 422 });
      }
      if (password && password.length < 6) {
        return NextResponse.json({ ok: false, message: "Password must be at least 6 characters." }, { status: 422 });
      }

      target.full_name = fullName;
      target.email = email || null;
      target.contact_number = contact || null;
      if (password) {
        target.password_hash = bcrypt.hashSync(password, 10);
      }

      await upsertUserToSupabase(target);
      addAuditLog({
        user_id: user.user_id,
        action: "Update Staff Account",
        entity_type: "User",
        entity_id: targetUid,
        details: `Updated staff account #${targetUid} (${target.full_name}).`,
      });
      return NextResponse.json({ ok: true, message: `Updated ${target.full_name}.` });
    }

    if (action === "delete_staff") {
      const targetUid = Number(body.user_id ?? 0);
      const idx = store.users.findIndex((u) => u.user_id === targetUid && u.role === "Staff");
      if (idx === -1) return NextResponse.json({ ok: false, message: "Staff account not found." }, { status: 404 });

      if (store.requests.some((request) => request.assigned_staff_id === targetUid && !["Delivered", "Cancelled"].includes(request.status))) {
        return NextResponse.json({ ok: false, message: "This staff member has active assignments. Reassign or complete their requests before deleting the account." }, { status: 409 });
      }

      const [removed] = store.users.splice(idx, 1);
      await deleteUserFromSupabase(targetUid);
      addAuditLog({
        user_id: user.user_id,
        action: "Delete Staff Account",
        entity_type: "User",
        entity_id: targetUid,
        details: `Deleted staff account #${targetUid} (${removed.full_name} / @${removed.username}).`,
      });
      return NextResponse.json({ ok: true, message: `Deleted ${removed.full_name}.` });
    }

    return NextResponse.json({ ok: false, message: "Unknown action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Server error in admin portal.",
      },
      { status: 500 }
    );
  }
}
