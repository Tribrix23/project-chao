"use client";

import { useEffect, useRef, useState } from "react";
import { MAP_HEIGHT, MAP_WIDTH, type MapArea, type MapPoint, type StoreLayout } from "@/lib/store-layout";
import type { DispatchStaff } from "@/lib/dispatch";
import styles from "./floor-plan.module.css";

export function FloorPlan({ layout, floor, staff = [], selectedArea, selectedPath, pickupAreas = [], pinnedAreas = [], routePaths = [], nearestId, mode = "select", draftPath = [], onAreaSelect, onPathSelect, onPoint, onDraw, onAreaChange }: {
  layout: StoreLayout; floor: number; staff?: DispatchStaff[]; selectedArea?: string; selectedPath?: string;
  pickupAreas?: string[]; pinnedAreas?: string[]; routePaths?: string[]; nearestId?: number; mode?: "select" | "area" | "path";
  draftPath?: MapPoint[]; onAreaSelect: (area: MapArea) => void; onPathSelect?: (id: string) => void;
  onAreaChange?: (id: string, patch: Partial<MapArea>) => void;
  onPoint?: (point: MapPoint) => void; onDraw?: (bounds: { x: number; y: number; width: number; height: number }) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1), [pan, setPan] = useState({ x: 0, y: 0 });
  const [drawing, setDrawing] = useState<{ start: MapPoint; end: MapPoint } | null>(null);
  const drag = useRef<{ x: number; y: number; pan: MapPoint; moved: boolean } | null>(null);
  const manipulation = useRef<{ area: MapArea; start: MapPoint; kind: string } | null>(null);
  const suppressClick = useRef(false);
  const dimensions = layout.floors.find((item) => item.number === floor);
  const viewHeight = dimensions ? MAP_WIDTH * dimensions.height_m / dimensions.width_m : MAP_HEIGHT;
  const [pixelUnit, setPixelUnit] = useState(2);
  useEffect(() => {
    const update = () => { const matrix = svg.current?.getScreenCTM(); if (matrix) setPixelUnit(1 / Math.max(0.01, matrix.a * zoom)); };
    const observer = new ResizeObserver(update); if (svg.current) observer.observe(svg.current); update();
    return () => observer.disconnect();
  }, [zoom, viewHeight]);
  const sy = (y: number) => y * viewHeight / MAP_HEIGHT;
  const localPoint = (event: React.PointerEvent<SVGElement>) => {
    const p = svg.current!.createSVGPoint(); p.x = event.clientX; p.y = event.clientY;
    return p.matrixTransform(svg.current!.getScreenCTM()!.inverse());
  };
  const point = (event: React.PointerEvent<SVGElement>): MapPoint => {
    const local = localPoint(event);
    return { x: Math.max(0, Math.min(MAP_WIDTH, (local.x - pan.x) / zoom)), y: Math.max(0, Math.min(MAP_HEIGHT, (local.y - pan.y) / zoom / viewHeight * MAP_HEIGHT)) };
  };
  function beginArea(event: React.PointerEvent<SVGElement>, area: MapArea, kind = "move") {
    if (!onAreaChange || mode !== "select" || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); onAreaSelect(area);
    manipulation.current = { area: structuredClone(area), start: point(event), kind };
    suppressClick.current = false; svg.current?.setPointerCapture(event.pointerId);
  }
  const areas = layout.areas.filter((area) => area.floor === floor);
  const line = (points: MapPoint[]) => points.map((p) => `${p.x},${sy(p.y)}`).join(" ");
  return <div className={styles.viewport}>
    <div className={styles.controls} role="group" aria-label="Map zoom"><button type="button" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}>−</button><span>{Math.round(zoom * 100)}%</span><button type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(4, zoom + 0.25))}>+</button><button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit</button></div>
    <svg ref={svg} className={`${styles.svg} ${mode === "area" ? styles.draw : ""}`} viewBox={`-40 -40 1080 ${viewHeight + 80}`} aria-label={`${dimensions?.label || `Floor ${floor}`} interactive floor plan`} role="group"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if (mode === "area") { const p = point(event); setDrawing({ start: p, end: p }); svg.current?.setPointerCapture(event.pointerId); }
        else if (mode === "select") { const p = localPoint(event); drag.current = { x: p.x, y: p.y, pan: { ...pan }, moved: false }; svg.current?.setPointerCapture(event.pointerId); }
      }}
      onPointerMove={(event) => {
        if (manipulation.current) {
          const { area, start, kind } = manipulation.current; const p = point(event);
          const dx = p.x - start.x, dy = p.y - start.y;
          if (Math.abs(dx) + Math.abs(dy) > 1) suppressClick.current = true;
          if (kind === "access") onAreaChange?.(area.id, { access: { x: Math.max(area.x, Math.min(area.x + area.width, p.x)), y: Math.max(area.y, Math.min(area.y + area.height, p.y)) } });
          else if (kind === "move") onAreaChange?.(area.id, { x: Math.max(0, Math.min(MAP_WIDTH - area.width, area.x + dx)), y: Math.max(0, Math.min(MAP_HEIGHT - area.height, area.y + dy)) });
          else {
            const left = kind.includes("w") ? Math.max(0, Math.min(area.x + area.width - 24, area.x + dx)) : area.x;
            const top = kind.includes("n") ? Math.max(0, Math.min(area.y + area.height - 24, area.y + dy)) : area.y;
            const right = kind.includes("e") ? Math.min(MAP_WIDTH, Math.max(area.x + 24, area.x + area.width + dx)) : area.x + area.width;
            const bottom = kind.includes("s") ? Math.min(MAP_HEIGHT, Math.max(area.y + 24, area.y + area.height + dy)) : area.y + area.height;
            onAreaChange?.(area.id, { x: left, y: top, width: right - left, height: bottom - top });
          }
        }
        else if (drawing) setDrawing({ ...drawing, end: point(event) });
        else if (drag.current) {
          const p = localPoint(event); const dx = p.x - drag.current.x; const dy = p.y - drag.current.y;
          if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
          setPan({ x: drag.current.pan.x + dx, y: drag.current.pan.y + dy });
        }
      }}
      onPointerUp={(event) => {
        if (drawing) { const end = point(event); const bounds = { x: Math.min(drawing.start.x, end.x), y: Math.min(drawing.start.y, end.y), width: Math.abs(end.x - drawing.start.x), height: Math.abs(end.y - drawing.start.y) }; if (bounds.width >= 8 && bounds.height >= 8) onDraw?.(bounds); setDrawing(null); }
        manipulation.current = null; drag.current = null; if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { manipulation.current = null; drag.current = null; setDrawing(null); }}
      onClick={(event) => { if (mode === "path" && event.target === svg.current) onPoint?.(point(event as unknown as React.PointerEvent<SVGElement>)); }}>
      <defs><pattern id="map-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#dce2de" strokeWidth="0.7" /></pattern></defs>
      <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
        <rect width={MAP_WIDTH} height={viewHeight} fill="#fff" stroke="#66796d" strokeWidth="3" pointerEvents="none" />
        <rect width={MAP_WIDTH} height={viewHeight} fill="url(#map-grid)" pointerEvents="none" />
        {areas.map((area) => <g key={area.id} role="button" tabIndex={0} aria-label={`${area.name}${area.section ? `, ${area.section}` : ""}`} aria-pressed={selectedArea === area.id}
          onPointerDown={(event) => { if (mode !== "area") event.stopPropagation(); beginArea(event, area); }}
          onClick={(event) => { if (mode !== "area") { event.stopPropagation(); if (!suppressClick.current) onAreaSelect(area); suppressClick.current = false; } }}
          onKeyDown={(event) => { if (onAreaChange && mode === "select" && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) { event.preventDefault(); const step = event.shiftKey ? 20 : 5; onAreaChange(area.id, { x: Math.max(0, Math.min(MAP_WIDTH - area.width, area.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0))), y: Math.max(0, Math.min(MAP_HEIGHT - area.height, area.y + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0))) }); } else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onAreaSelect(area); } }} className={`${styles.area} ${onAreaChange && mode === "select" ? styles.movable : ""}`}>
          <title>{area.name}</title>
          <rect x={area.x} y={sy(area.y)} width={area.width} height={sy(area.height)} fill={pickupAreas.includes(area.id) ? "#fff1c6" : ["stairs", "lift"].includes(area.kind) ? "#e8eef0" : "#f0f3ef"} stroke={selectedArea === area.id ? "#176140" : pickupAreas.includes(area.id) ? "#c89522" : "#a9b8ae"} strokeWidth={selectedArea === area.id ? 2.5 : 1.2} vectorEffect="non-scaling-stroke" rx="2" />
          <text x={area.x + area.width / 2} y={sy(area.y + area.height / 2) - 3 * pixelUnit} textAnchor="middle" className={styles.areaName} style={{ fontSize: 12 * pixelUnit }}>{area.name.length > Math.max(5, Math.floor(area.width / (7 * pixelUnit))) ? `${area.name.slice(0, Math.max(4, Math.floor(area.width / (7 * pixelUnit)) - 1))}…` : area.name}</text>
          {area.width / pixelUnit > 80 && <text x={area.x + area.width / 2} y={sy(area.y + area.height / 2) + 11 * pixelUnit} textAnchor="middle" className={styles.areaKind} style={{ fontSize: 8 * pixelUnit }}>{area.kind === "section" ? "ITEM SECTION" : area.kind.toUpperCase()}</text>}
        </g>)}
        {layout.paths.filter((path) => layout.areas.find((area) => area.id === path.from)?.floor === floor && path.transition_m === null).map((path) => <polyline key={path.id} points={line(path.points)} fill="none" stroke={selectedPath === path.id ? "#c67433" : routePaths.includes(path.id) ? "#167aa4" : "#bcc9c0"} strokeWidth={routePaths.includes(path.id) ? 4 : 2.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={routePaths.includes(path.id) ? "12 7" : undefined} role="button" tabIndex={onPathSelect ? 0 : undefined} aria-label={`Walkway ${layout.areas.find((area) => area.id === path.from)?.name} to ${layout.areas.find((area) => area.id === path.to)?.name}`} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onPathSelect?.(path.id); }} onKeyDown={(event) => { if (event.key === "Enter") onPathSelect?.(path.id); }} />)}
        {areas.map((area) => <circle key={`access-${area.id}`} cx={area.access.x} cy={sy(area.access.y)} r={(pickupAreas.includes(area.id) ? 5 : 3) * pixelUnit} fill={pickupAreas.includes(area.id) ? "#d9971c" : "#708779"} stroke="white" strokeWidth={1.5 * pixelUnit} pointerEvents="none" />)}
        {areas.filter((area) => pinnedAreas.includes(area.id) || pickupAreas.includes(area.id)).map((area) => {
          const pinX = area.x + area.width - 18 * pixelUnit;
          const pinY = sy(area.y) + 26 * pixelUnit;
          return (
            <g key={`pin-${area.id}`} transform={`translate(${pinX} ${pinY}) scale(${pixelUnit})`} pointerEvents="none">
              <path
                d="M0,-18 C-7,-18 -12,-12 -12,-6 C-12,3 0,14 0,14 C0,14 12,3 12,-6 C12,-12 7,-18 0,-18 Z"
                fill="#E53935"
                stroke="#ffffff"
                strokeWidth="2"
              />
              <circle cx="0" cy="-6" r="4.2" fill="#ffffff" />
            </g>
          );
        })}
        {onAreaChange && mode === "select" && areas.filter((area) => area.id === selectedArea).map((area) => <g key={`handles-${area.id}`}>
          {(["nw", "ne", "sw", "se"] as const).map((corner) => <rect key={corner} x={(corner.includes("w") ? area.x : area.x + area.width) - 7 * pixelUnit} y={sy(corner.includes("n") ? area.y : area.y + area.height) - 7 * pixelUnit} width={14 * pixelUnit} height={14 * pixelUnit} rx={2 * pixelUnit} fill="white" stroke="#176140" strokeWidth={1.8 * pixelUnit} style={{ cursor: `${corner}-resize` }} onPointerDown={(event) => beginArea(event, area, corner)}><title>Drag to resize {area.name}</title></rect>)}
          <circle cx={area.access.x} cy={sy(area.access.y)} r={7 * pixelUnit} fill="#167aa4" stroke="white" strokeWidth={2 * pixelUnit} style={{ cursor: "move" }} onPointerDown={(event) => beginArea(event, area, "access")}><title>Drag the walkway connection point</title></circle>
        </g>)}
        {staff.filter((person) => person.current_floor === floor && person.area_id).map((person, index, people) => {
          const area = areas.find((area) => area.id === person.area_id); if (!area) return null;
          const cluster = people.filter((candidate) => candidate.area_id === person.area_id); const offset = cluster.findIndex((candidate) => candidate.user_id === person.user_id) * 34 * pixelUnit;
          return <g key={person.user_id} transform={`translate(${area.access.x + offset} ${sy(area.access.y) - 22 * pixelUnit})`} pointerEvents="none"><title suppressHydrationWarning>{`${person.full_name}: ${person.fresh ? person.availability : "Location expired"}`}</title><circle r={(person.user_id === nearestId ? 16 : 14) * pixelUnit} fill={person.eligible ? "#175938" : "#8c9890"} stroke={person.user_id === nearestId ? "#fff" : "#edf2ed"} strokeWidth={3 * pixelUnit} suppressHydrationWarning /><text textAnchor="middle" y={4 * pixelUnit} fill="white" fontSize={11 * pixelUnit} fontWeight="700">{person.full_name.split(" ").map((word) => word[0]).slice(0, 2).join("")}</text><text y={30 * pixelUnit} textAnchor="middle" className={styles.staffName} style={{ fontSize: 10 * pixelUnit, strokeWidth: 3 * pixelUnit }}>{person.full_name}</text></g>;
        })}
        {draftPath.length > 0 && <polyline points={line(draftPath)} fill="none" stroke="#167aa4" strokeWidth="5" strokeDasharray="8 6" pointerEvents="none" />}
        {drawing && <rect x={Math.min(drawing.start.x, drawing.end.x)} y={sy(Math.min(drawing.start.y, drawing.end.y))} width={Math.abs(drawing.end.x - drawing.start.x)} height={sy(Math.abs(drawing.end.y - drawing.start.y))} fill="#d9eee3" fillOpacity="0.7" stroke="#175938" strokeDasharray="8 4" pointerEvents="none" />}
        {!areas.length && <text x="500" y={viewHeight / 2} textAnchor="middle" className={styles.blank} pointerEvents="none">{onAreaChange ? 'Click "+ Add area" above to place an area' : dimensions ? "No areas mapped on this floor" : "Click Edit floor plan to begin"}</text>}
      </g>
    </svg>
    <div className={styles.scale}>{dimensions ? `${dimensions.width_m} m × ${dimensions.height_m} m · Area-level staff positions` : "No store layout configured"}</div>
  </div>;
}
