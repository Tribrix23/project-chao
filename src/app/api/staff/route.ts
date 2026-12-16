import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createRetrievalBatch } from "@/lib/algorithms/batchingEngine";
import { addAuditLog, ensureSupabaseHydrated, getStore, nowManilaSql, upsertUserToSupabase } from "@/lib/db";
import { submitAssistanceRequest } from "@/lib/repositories";
import { autoAssignPendingRequests, updateStaffPresence, DispatchError } from "@/lib/dispatch";
import { getAuthUser } from "@/lib/session";
import { getStaffPortalData, syncStaffChanges } from "@/app/staff/staff-service";

export async function GET() {
  const user = await getAuthUser();
  if (!user || !["Staff", "Administrator"].includes(user.role)) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  await ensureSupabaseHydrated(true);
  autoAssignPendingRequests();
  const data = await getStaffPortalData(user);

  return NextResponse.json({
    ok: true,
    openQueue: data.openQueue,
    presence: data.presence,
    floors: data.floors,
    layout: data.layout,
    helpCalls: data.openHelpCalls,
    kpiCounts: data.kpiCounts,
  });
}

export async function POST(req: Request) {
  const user = await getAuthUser();
  if (!user || !["Staff", "Administrator"].includes(user.role)) {
    return NextResponse.json(
      { ok: false, message: "Unauthorized. Please sign in as Staff." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? "").trim();
    const store = getStore();
    const now = nowManilaSql();

    if (action === "update_presence") {
      if (user.role !== "Staff") return NextResponse.json({ ok: false, message: "Sign in as staff to update your location." }, { status: 403 });
      updateStaffPresence(user.user_id, Number(body.floor), String(body.section ?? ""), String(body.availability ?? ""), typeof body.area_id === "string" ? body.area_id : undefined);
      const updatedStaff = store.users.find((u) => u.user_id === user.user_id);
      if (updatedStaff) {
        await upsertUserToSupabase(updatedStaff);
      }
      await syncStaffChanges();
      return NextResponse.json({ ok: true, message: "Location and availability updated." });
    }

    if (action === "update_status") {
      const reqId = Number(body.request_id ?? 0);
      const newStatus = String(body.new_status ?? "").trim();
      const reason = String(body.cancellation_reason ?? "").trim();
      const allowed = [
        "Pending",
        "Assigned",
        "In Retrieval",
        "En Route to Customer",
        "Delivered",
        "Cancelled",
      ];

      if (reqId <= 0 || !allowed.includes(newStatus)) {
        return NextResponse.json(
          { ok: false, message: "Invalid request or status." },
          { status: 422 }
        );
      }

      if (newStatus === "Cancelled" && reason === "") {
        return NextResponse.json(
          {
            ok: false,
            message:
              "Please provide a brief cancellation reason (e.g. item damaged or customer left).",
          },
          { status: 422 }
        );
      }

      const target = store.requests.find((r) => r.request_id === reqId);
      if (!target) {
        return NextResponse.json(
          { ok: false, message: "Request not found." },
          { status: 404 }
        );
      }

      if (target.assigned_staff_id !== user.user_id || user.role !== "Staff") return NextResponse.json({ ok: false, message: "Only the assigned staff member can update this request." }, { status: 403 });
      const transitions: Record<string, string[]> = { Assigned: ["In Retrieval", "Cancelled"], "In Retrieval": ["En Route to Customer", "Cancelled"], "En Route to Customer": ["Delivered", "Cancelled"] };
      if (!transitions[target.status]?.includes(newStatus)) return NextResponse.json({ ok: false, message: "This status change is no longer available. Refresh the request." }, { status: 409 });

      const stRow = store.request_statuses.find((s) => s.label === newStatus);
      const statusId = stRow ? stRow.id : 1;
      const prevStatus = target.status;

      target.status = newStatus;
      target.status_id = statusId;
      target.updated_at = now;

      if (newStatus === "Delivered") {
        if (target.assigned_staff_id === null) target.assigned_staff_id = user.user_id;
        target.delivered_at = now;
      } else if (newStatus === "Cancelled") {
        target.cancellation_reason = reason;
        if (prevStatus !== "Cancelled") {
          const items = store.request_items.filter((ri) => ri.request_id === reqId);
          for (const it of items) {
            const prod = store.products.find((p) => p.product_id === it.product_id);
            if (prod) {
              prod.stock_quantity += it.quantity;
              prod.availability_status =
                prod.stock_quantity <= 0
                  ? "Out of Stock"
                  : prod.stock_quantity <= prod.low_stock_threshold
                  ? "Low Stock"
                  : "Available";
            }
          }
        }
      } else {
        if (target.assigned_staff_id === null) target.assigned_staff_id = user.user_id;
      }

      if (target.batch_id !== null) {
        const batch = store.batches.find((candidate) => candidate.batch_id === target.batch_id);
        if (batch && store.requests.filter((request) => request.batch_id === batch.batch_id).every((request) => ["Delivered", "Cancelled"].includes(request.status))) {
          batch.batch_status = "Completed"; batch.completed_at = now;
        }
      }

      addAuditLog({
        user_id: user.user_id,
        action: "Update Status",
        entity_type: "Request",
        entity_id: reqId,
        details: `Updated request #${reqId} to ${newStatus}${
          reason !== "" ? ` (${reason})` : ""
        }`,
      });
      await syncStaffChanges();

      return NextResponse.json({
        ok: true,
        message: `Request #${reqId} updated to ${newStatus}.`,
      });
    }

    if (action === "override_priority") {
      const reqId = Number(body.request_id ?? 0);
      const newPrio = String(body.priority_class ?? "").trim();
      if (reqId <= 0 || !["High", "Normal", "Low"].includes(newPrio)) {
        return NextResponse.json(
          { ok: false, message: "Invalid priority override." },
          { status: 422 }
        );
      }

      const target = store.requests.find((request) => request.request_id === reqId);
      if (!target || target.assigned_staff_id !== user.user_id || ["Delivered", "Cancelled"].includes(target.status)) return NextResponse.json({ ok: false, message: "Only your active assigned requests can be updated." }, { status: 403 });

      store.ml_records.push({
        ml_record_id: store.nextIds.ml_record_id++,
        request_id: reqId,
        reviewed_by: user.user_id,
        model_version: "staff-override",
        priority_class: newPrio,
        confidence_score: 1.0,
        contributing_factors: `Manually overridden by ${user.full_name}`,
        anomaly_score: 0.0,
        anomaly_flag: "Normal",
        review_status: "Reviewed",
        cluster_label: "Staff Override",
        created_at: now,
      });

      addAuditLog({
        user_id: user.user_id,
        action: "Override Priority",
        entity_type: "Request",
        entity_id: reqId,
        details: `Overrode priority of request #${reqId} to ${newPrio}`,
      });
      await syncStaffChanges();

      return NextResponse.json({
        ok: true,
        message: `Priority overridden to ${newPrio} (logged for audit).`,
      });
    }

    if (action === "create_batch") {
      const idsRaw = Array.isArray(body.request_ids) ? body.request_ids : [];
      const ids = idsRaw.map((v) => Number(v)).filter((v) => v > 0);
      const batchId = createRetrievalBatch(ids, user.user_id);
      await syncStaffChanges();
      return NextResponse.json({
        ok: true,
        message: `Created retrieval batch #${batchId} (${ids.length} requests).`,
      });
    }

    if (action === "complete_batch") {
      const batchId = Number(body.batch_id ?? 0);
      const batch = store.batches.find((b) => b.batch_id === batchId);
      if (!batch) {
        return NextResponse.json({ ok: false, message: "Invalid batch ID." }, { status: 422 });
      }
      if (batch.assigned_staff_id !== user.user_id) return NextResponse.json({ ok: false, message: "This batch is assigned to another staff member." }, { status: 403 });
      if (store.requests.some((request) => request.batch_id === batchId && !["Delivered", "Cancelled"].includes(request.status))) return NextResponse.json({ ok: false, message: "Complete or cancel the requests in this batch first." }, { status: 409 });
      batch.batch_status = "Completed";
      batch.completed_at = now;

      addAuditLog({
        user_id: user.user_id,
        action: "Complete Batch",
        entity_type: "Batch",
        entity_id: batchId,
        details: `Marked retrieval batch #${batchId} as Completed.`,
      });
      await syncStaffChanges();

      return NextResponse.json({
        ok: true,
        message: `Batch #${batchId} marked as Completed.`,
      });
    }

    if (action === "staff_assisted_submit") {
      const pid = Number(body.product_id ?? 0);
      const qty = Math.max(1, Number(body.quantity ?? 1));
      const spId = Number(body.service_point_id ?? 0);
      const custName = String(body.customer_name ?? "").trim();
      const custNote = String(body.customer_note ?? "").trim();

      const res = submitAssistanceRequest({
        sessionToken: `staff-assist-${user.user_id}`,
        basketMap: pid > 0 ? { [pid]: qty } : {},
        servicePointId: spId,
        submissionToken: `staff_${crypto.randomBytes(12).toString("hex")}`,
        customerName: custName || null,
        customerNote: custNote || null,
        submittedByStaffId: user.user_id,
      });
      if (res.ok) {
        await syncStaffChanges();
      }

      return NextResponse.json(res, { status: res.ok ? 200 : 422 });
    }

    return NextResponse.json({ ok: false, message: "Unknown action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Server error in staff portal.",
      },
      { status: err instanceof DispatchError ? err.status : 500 }
    );
  }
}
