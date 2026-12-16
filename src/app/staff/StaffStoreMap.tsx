"use client";

import React, { useMemo, useState } from "react";
import type { DispatchStaff, FloorOption } from "@/lib/dispatch";
import type { HydratedRequest } from "@/lib/repositories";
import { emptyLayout, pickupRoute, type MapArea, type StoreLayout } from "@/lib/store-layout";

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 650;

export function StaffStoreMap({
  layout,
  floors,
  presence,
  openQueue,
}: {
  layout: StoreLayout | null;
  floors: FloorOption[];
  presence: DispatchStaff;
  openQueue: HydratedRequest[];
}) {
  const safeLayout = layout ?? emptyLayout();

  // Map each assigned item to its matching MapArea
  const itemLocations = useMemo(() => {
    const matches: Array<{
      area: MapArea;
      requestCode: string;
      productName: string;
      aisle: string;
      shelf: string;
      quantity: number;
    }> = [];
    for (const req of openQueue) {
      for (const item of req.items) {
        const floorNum = Number(String(item.floor_label).replace(/\D+/g, "")) || 1;
        const area = safeLayout.areas.find(
          (a) =>
            a.floor === floorNum &&
            a.section.trim().toLowerCase() === item.section.trim().toLowerCase()
        );
        if (area) {
          matches.push({
            area,
            requestCode: req.request_code,
            productName: item.product_name_snapshot,
            aisle: item.aisle,
            shelf: item.shelf_height,
            quantity: item.quantity,
          });
        }
      }
    }
    return matches;
  }, [openQueue, safeLayout.areas]);

  const staffArea = useMemo(() => {
    if (presence.area_id) {
      const byId = safeLayout.areas.find((a) => a.id === presence.area_id);
      if (byId) return byId;
    }
    if (presence.current_floor != null && presence.current_section) {
      return safeLayout.areas.find(
        (a) =>
          a.floor === presence.current_floor &&
          a.section.trim().toLowerCase() === presence.current_section.trim().toLowerCase()
      );
    }
    return undefined;
  }, [presence, safeLayout.areas]);

  const defaultFloor =
    itemLocations[0]?.area.floor ??
    staffArea?.floor ??
    presence.current_floor ??
    safeLayout.floors[0]?.number ??
    floors[0]?.number ??
    1;
  const [selectedFloor, setSelectedFloor] = useState<number>(defaultFloor);
  const [zoom, setZoom] = useState<number>(1);

  const floorList = useMemo(() => {
    const map = new Map<number, { number: number; label: string }>();
    for (const f of floors) map.set(f.number, { number: f.number, label: f.label });
    for (const f of safeLayout.floors) map.set(f.number, { number: f.number, label: f.label });
    if (map.size === 0) map.set(1, { number: 1, label: "Floor 1" });
    return [...map.values()].sort((a, b) => a.number - b.number);
  }, [floors, safeLayout.floors]);

  const floorMeta = safeLayout.floors.find((f) => f.number === selectedFloor);
  const viewHeight = floorMeta ? (floorMeta.height_m / floorMeta.width_m) * MAP_WIDTH : MAP_HEIGHT;
  const sy = (y: number) => (y / MAP_HEIGHT) * viewHeight;

  const floorAreas = safeLayout.areas.filter((a) => a.floor === selectedFloor);
  const floorPaths = safeLayout.paths.filter(
    (p) =>
      p.transition_m === null &&
      safeLayout.areas.find((a) => a.id === p.from)?.floor === selectedFloor
  );

  const pinnedAreaIds = new Set(
    itemLocations.filter((m) => m.area.floor === selectedFloor).map((m) => m.area.id)
  );

  const route = useMemo(() => {
    if (!staffArea || itemLocations.length === 0) return null;
    const targetIds = [...new Set(itemLocations.map((m) => m.area.id))];
    return pickupRoute(safeLayout, staffArea.id, targetIds);
  }, [staffArea, itemLocations, safeLayout]);

  const routePathIds = new Set(route?.paths ?? []);

  // Compute arrow rotation pointing from staff's current location toward first item on this floor
  const staffArrowAngleDeg = useMemo(() => {
    if (!staffArea || staffArea.floor !== selectedFloor) return 0;
    const firstTarget = itemLocations.find((m) => m.area.floor === selectedFloor)?.area;
    if (!firstTarget || firstTarget.id === staffArea.id) return 0;
    const dx = (firstTarget.x + firstTarget.width / 2) - (staffArea.x + staffArea.width / 2);
    const dy = sy(firstTarget.y + firstTarget.height / 2) - sy(staffArea.y + staffArea.height * 0.66);
    return (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  }, [staffArea, selectedFloor, itemLocations, viewHeight]);

  return (
    <section
      style={{
        background: "var(--sa-surface)",
        border: "1px solid var(--sa-border)",
        borderRadius: 16,
        padding: "1.25rem",
      }}
      aria-label="Store floor map"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Store map &amp; item markers</h2>
          <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", color: "var(--sa-text-muted)" }}>
            {staffArea
              ? `Your current location: ${staffArea.name} (Floor ${staffArea.floor})`
              : presence.current_floor != null
                ? `Your current floor: Floor ${presence.current_floor}${presence.current_section ? ` · ${presence.current_section}` : ""}`
                : "Set your area in My availability to show your arrow on the map."}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="sa-btn sa-btn--outline sa-btn--sm" onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}>−</button>
          <span style={{ fontSize: "0.78rem", color: "var(--sa-text-muted)", minWidth: 42, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="sa-btn sa-btn--outline sa-btn--sm" onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}>+</button>
          {zoom > 1 && <button type="button" className="sa-btn sa-btn--outline sa-btn--sm" onClick={() => setZoom(1)}>Reset</button>}
          {floorList.map((f) => (
            <button
              key={f.number}
              type="button"
              className={`sa-btn sa-btn--sm ${selectedFloor === f.number ? "sa-btn--green" : "sa-btn--outline"}`}
              onClick={() => setSelectedFloor(f.number)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          border: "1px solid var(--sa-border)",
          borderRadius: 12,
          overflow: "auto",
          background: "#f4f7f5",
        }}
      >
        <svg
          viewBox={`-30 -30 ${MAP_WIDTH + 60} ${viewHeight + 60}`}
          style={{ width: `${zoom * 100}%`, height: "auto", display: "block", minHeight: 320 }}
          role="img"
          aria-label={`Floor ${selectedFloor} map`}
        >
          <defs>
            <pattern id="staff-map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M40 0H0V40" fill="none" stroke="#dce2de" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width={MAP_WIDTH} height={viewHeight} fill="#ffffff" stroke="#66796d" strokeWidth="3" />
          <rect width={MAP_WIDTH} height={viewHeight} fill="url(#staff-map-grid)" />

          {floorAreas.map((area) => {
            const hasItem = pinnedAreaIds.has(area.id);
            const isStaffHere = staffArea?.id === area.id;
            return (
              <g key={area.id}>
                <rect
                  x={area.x}
                  y={sy(area.y)}
                  width={area.width}
                  height={sy(area.height)}
                  fill={hasItem ? "#fff1c6" : isStaffHere ? "#e1f3ea" : "#f0f3ef"}
                  stroke={isStaffHere ? "#175938" : hasItem ? "#c89522" : "#a9b8ae"}
                  strokeWidth={isStaffHere || hasItem ? 2.5 : 1.2}
                  rx="4"
                />
                <text
                  x={area.x + area.width / 2}
                  y={sy(area.y + area.height * 0.34)}
                  textAnchor="middle"
                  fill="#1f2937"
                  fontSize="16"
                  fontWeight="700"
                >
                  {area.name}
                </text>
              </g>
            );
          })}

          {floorPaths.map((p) => {
            const isRoute = routePathIds.has(p.id);
            return (
              <polyline
                key={p.id}
                points={p.points.map((pt) => `${pt.x},${sy(pt.y)}`).join(" ")}
                fill="none"
                stroke={isRoute ? "#167aa4" : "#bcc9c0"}
                strokeWidth={isRoute ? 4.5 : 2.5}
                strokeDasharray={isRoute ? "10 6" : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Red item location pins */}
          {floorAreas
            .filter((area) => pinnedAreaIds.has(area.id))
            .map((area) => {
              const pinX = area.x + area.width - 20;
              const pinY = sy(area.y) + 28;
              return (
                <g key={`item-pin-${area.id}`} transform={`translate(${pinX} ${pinY})`}>
                  <path
                    d="M0,-20 C-8,-20 -14,-13 -14,-6 C-14,4 0,16 0,16 C0,16 14,4 14,-6 C14,-13 8,-20 0,-20 Z"
                    fill="#E53935"
                    stroke="#ffffff"
                    strokeWidth="2.2"
                  />
                  <circle cx="0" cy="-6" r="4.8" fill="#ffffff" />
                </g>
              );
            })}

          {/* Staff current location directional arrow (placed clearly INSIDE the area) */}
          {staffArea && staffArea.floor === selectedFloor && (
            <g
              transform={`translate(${staffArea.x + staffArea.width / 2} ${sy(staffArea.y + staffArea.height * 0.66)})`}
              aria-label="Your current location"
            >
              <circle r="28" fill="#175938" fillOpacity="0.18" />
              <g transform={`rotate(${staffArrowAngleDeg})`}>
                <path
                  d="M0,-22 L17,15 L0,7 L-17,15 Z"
                  fill="#175938"
                  stroke="#ffffff"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
              </g>
              <text
                y="34"
                textAnchor="middle"
                fill="#175938"
                fontSize="13"
                fontWeight="800"
              >
                YOU
              </text>
            </g>
          )}

          {floorAreas.length === 0 && (
            <text x={MAP_WIDTH / 2} y={viewHeight / 2} textAnchor="middle" fill="#64748b" fontSize="16">
              No areas mapped on Floor {selectedFloor} yet. Ask Admin to set up the floor plan.
            </text>
          )}
        </svg>
      </div>

      <div
        style={{
          display: "flex",
          gap: "1.25rem",
          flexWrap: "wrap",
          marginTop: "0.85rem",
          fontSize: "0.82rem",
          color: "var(--sa-text-muted)",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
          <strong style={{ color: "#175938" }}>▲</strong> Your current location (arrow)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
          <span
            style={{
              display: "inline-block",
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: "#E53935",
            }}
          />
          Assigned item location (red pin)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
          <span style={{ display: "inline-block", width: 16, height: 3, background: "#167aa4" }} />
          Walking route
        </span>
      </div>

      {itemLocations.length > 0 && (
        <div style={{ marginTop: "1rem", display: "grid", gap: "0.5rem" }}>
          <strong style={{ fontSize: "0.85rem" }}>Assigned items on map</strong>
          {itemLocations.map((loc, idx) => (
            <div
              key={`${loc.requestCode}-${loc.productName}-${idx}`}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "0.75rem",
                padding: "0.55rem 0.75rem",
                border: "1px solid var(--sa-border)",
                borderRadius: 10,
                fontSize: "0.83rem",
              }}
            >
              <span>
                <strong>{loc.quantity} × {loc.productName}</strong> ({loc.requestCode})
              </span>
              <span style={{ color: "var(--sa-text-muted)" }}>
                Floor {loc.area.floor} · {loc.area.name} · Aisle {loc.aisle} · {loc.shelf}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
