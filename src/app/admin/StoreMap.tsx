"use client";

import { useEffect, useState } from "react";
import type { DispatchFeed } from "@/lib/dispatch";
import { emptyLayout, pickupRoute, validateLayout, type MapArea, type MapPoint, type StoreLayout } from "@/lib/store-layout";
import { FloorPlan } from "./FloorPlan";
import styles from "./store-map.module.css";

const uid = () => crypto.randomUUID();
export function StoreMap({ feed, target, onUpdate, onEditingChange }: { feed: DispatchFeed; target: string; onUpdate: (data: DispatchFeed) => void; onEditingChange?: (editing: boolean) => void }) {
  const saved = feed.layout ?? emptyLayout();
  const request = feed.requests.find((row) => target === `request:${row.request_id}`);
  const stops = request?.stops ?? [];
  const stopAreas = stops.map((stop) => saved.areas.find((area) => area.floor === stop.floor && area.section === stop.section && !!area.section)).filter((area): area is MapArea => !!area);
  const [floor, setFloor] = useState(stopAreas[0]?.floor ?? saved.floors[0]?.number ?? feed.floors[0]?.number ?? 1);
  const [selectedId, setSelectedId] = useState(stopAreas[0]?.id ?? ""), [selectedPath, setSelectedPath] = useState("");
  const [focus, setFocus] = useState<"request" | "area">("request");
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState<StoreLayout>(saved);
  const [mode, setMode] = useState<"select" | "area" | "path">("select");
  const [startArea, setStartArea] = useState(""), [points, setPoints] = useState<MapPoint[]>([]);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [staffId, setStaffId] = useState(""), [availability, setAvailability] = useState("Available");
  const [floorLabel, setFloorLabel] = useState(`Floor ${floor}`);
  const [width, setWidth] = useState(""), [height, setHeight] = useState("");
  const [transitionTo, setTransitionTo] = useState(""), [transitionDistance, setTransitionDistance] = useState("");
  const layout = editing ? draft : saved;
  const selected = layout.areas.find((area) => area.id === selectedId);
  const currentFloor = layout.floors.find((item) => item.number === floor);
  const floors = [...new Map([...feed.floors.map((item) => [item.number, { number: item.number, label: item.label }] as const), ...layout.floors.map((item) => [item.number, item] as const)]).values()].sort((a, b) => a.number - b.number);
  useEffect(() => {
    const stop = feed.requests.find((row) => target === `request:${row.request_id}`)?.stops[0];
    const area = saved.areas.find((area) => area.floor === stop?.floor && area.section === stop?.section && !!area.section);
    if (area) { setFloor(area.floor); setSelectedId(area.id); } setFocus("request");
    // Refresh markers without resetting manually selected map areas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  const areaCandidates = selected && !editing ? feed.staff.filter((person) => person.eligible && person.area_id).flatMap((person) => {
    const route = pickupRoute(saved, person.area_id!, [selected.id]); return route ? [{ ...person, route }] : [];
  }).sort((a, b) => a.route.first_distance_m - b.route.first_distance_m || a.active_requests - b.active_requests) : [];
  const nearest = focus === "area" ? areaCandidates[0] : request?.candidates[0];
  const pickupAreas = focus === "area" && selected ? [selected.id] : stopAreas.map((area) => area.id);
  const pinnedAreas = layout.areas
    .filter((area) => area.floor === floor && area.section && feed.products.some((p) => p.floor === area.floor && p.section === area.section))
    .map((area) => area.id);
  const inventory = selected ? feed.products.filter((item) => item.floor === selected.floor && item.section === selected.section && !!selected.section) : [];

  function buildCatalogLayout(): StoreLayout {
    const next = emptyLayout();
    const productsByFloor = new Map<number, Set<string>>();
    for (const f of feed.floors) {
      productsByFloor.set(f.number, new Set(f.sections.filter(Boolean)));
    }
    for (const p of feed.products) {
      if (!productsByFloor.has(p.floor)) productsByFloor.set(p.floor, new Set());
      if (p.section) productsByFloor.get(p.floor)!.add(p.section);
    }
    if (productsByFloor.size === 0) {
      productsByFloor.set(1, new Set(["General"]));
    }
    for (const [floorNum, sectionSet] of [...productsByFloor.entries()].sort((a, b) => a[0] - b[0])) {
      const label = feed.floors.find((f) => f.number === floorNum)?.label ?? `Floor ${floorNum}`;
      next.floors.push({ number: floorNum, label, width_m: 50, height_m: 35 });
      const sections = [...sectionSet];
      const floorAreas: MapArea[] = [];
      sections.forEach((sec, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const x = 60 + col * 300;
        const y = 60 + row * 210;
        const widthBox = 230;
        const heightBox = 140;
        const area: MapArea = {
          id: uid(),
          floor: floorNum,
          name: sec,
          section: sec,
          kind: "section",
          x,
          y,
          width: widthBox,
          height: heightBox,
          access: { x: x + widthBox / 2, y: y + heightBox },
        };
        floorAreas.push(area);
        next.areas.push(area);
      });
      for (let i = 0; i < floorAreas.length - 1; i++) {
        const from = floorAreas[i];
        const to = floorAreas[i + 1];
        next.paths.push({
          id: uid(),
          from: from.id,
          to: to.id,
          points: [from.access, to.access],
          transition_m: null,
        });
      }
    }
    return next;
  }

  async function autoBuildAndSave() {
    const generated = buildCatalogLayout();
    try {
      validateLayout(generated);
      if (await post({ action: "save", layout: generated })) {
        const firstOnFloor = generated.areas.find((a) => a.floor === floor) ?? generated.areas[0];
        if (firstOnFloor) {
          setFloor(firstOnFloor.floor);
          setSelectedId(firstOnFloor.id);
        }
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not generate floor plan.");
    }
  }

  function changeFloor(number: number) {
    setFloor(number); setSelectedId(""); setSelectedPath(""); setStartArea(""); setPoints([]);
    if (editing) ensureFloor(number);
    const item = layout.floors.find((item) => item.number === number);
    setFloorLabel(item?.label ?? `Floor ${number}`); setWidth(item ? String(item.width_m) : "50"); setHeight(item ? String(item.height_m) : "35");
  }
  function updateArea(patch: Partial<MapArea>, id = selectedId) {
    setDraft((previous) => {
      const area = previous.areas.find((item) => item.id === id); if (!area) return previous;
      const next = { ...area, ...patch };
      if (!patch.access && ["x", "y", "width", "height"].some((key) => key in patch)) next.access = {
        x: next.x + (area.access.x - area.x) / area.width * next.width,
        y: next.y + (area.access.y - area.y) / area.height * next.height,
      };
      next.access = {
        x: Math.max(next.x, Math.min(next.x + next.width, next.access.x)),
        y: Math.max(next.y, Math.min(next.y + next.height, next.access.y)),
      };
      return { ...previous, areas: previous.areas.map((item) => item.id === id ? next : item), paths: previous.paths.map((path) => path.transition_m !== null ? path : ({ ...path, points: path.points.map((point, index) => index === 0 && path.from === id ? next.access : index === path.points.length - 1 && path.to === id ? next.access : point) })) };
    });
  }
  function ensureFloor(targetFloor = floor) {
    const existing = draft.floors.find((item) => item.number === targetFloor);
    if (existing) return existing;
    const label = feed.floors.find((item) => item.number === targetFloor)?.label ?? `Floor ${targetFloor}`;
    const created = { number: targetFloor, label, width_m: 50, height_m: 35 };
    setDraft((previous) => previous.floors.some((item) => item.number === targetFloor)
      ? previous
      : { ...previous, floors: [...previous.floors, created].sort((a, b) => a.number - b.number) });
    return created;
  }
  function updateFloor(patch: { label?: string; width_m?: number; height_m?: number }) {
    setDraft((previous) => {
      const existing = previous.floors.find((item) => item.number === floor) ?? { number: floor, label: floorLabel.trim() || `Floor ${floor}`, width_m: 50, height_m: 35 };
      const updated = { ...existing, ...patch };
      return { ...previous, floors: [...previous.floors.filter((item) => item.number !== floor), updated].sort((a, b) => a.number - b.number) };
    });
  }
  function addArea(bounds?: { x: number; y: number; width: number; height: number }) {
    ensureFloor();
    const count = draft.areas.filter((item) => item.floor === floor).length;
    const box = bounds ?? { x: 80 + (count % 4) * 55, y: 80 + Math.floor(count / 4) % 4 * 55, width: 200, height: 130 };
    const area: MapArea = { id: uid(), floor, name: "New area", section: "", kind: "section", ...box, access: { x: box.x + box.width / 2, y: box.y + box.height } };
    setDraft((previous) => ({ ...previous, areas: [...previous.areas, area] })); setSelectedId(area.id); setMode("select"); setError("");
  }
  function selectArea(area: MapArea) {
    setSelectedPath(""); setSelectedId(area.id); setFocus("area");
    if (!editing || mode !== "path") return;
    if (!startArea) { setStartArea(area.id); setPoints([area.access]); }
    else if (startArea !== area.id) {
      if (draft.paths.some((path) => [path.from, path.to].includes(startArea) && [path.from, path.to].includes(area.id))) { setError("These areas already have a walkway. Select it to remove or redraw it."); return; }
      setDraft((previous) => ({ ...previous, paths: [...previous.paths, { id: uid(), from: startArea, to: area.id, points: [...points, area.access], transition_m: null }] })); setStartArea(""); setPoints([]); setMode("select"); setError("");
    }
  }
  async function post(body: unknown) {
    setBusy(true); setError("");
    try { const response = await fetch("/api/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await response.json(); if (!response.ok || !data.ok) throw new Error(data.message || "Could not save changes."); onUpdate(data); return true; }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save changes."); return false; }
    finally { setBusy(false); }
  }
  function editMap() {
    onEditingChange?.(true);
    const nextDraft = structuredClone(saved);
    if (!nextDraft.floors.some((item) => item.number === floor)) {
      const label = feed.floors.find((item) => item.number === floor)?.label ?? `Floor ${floor}`;
      nextDraft.floors = [...nextDraft.floors, { number: floor, label, width_m: 50, height_m: 35 }].sort((a, b) => a.number - b.number);
    }
    setDraft(nextDraft); setEditing(true);
    const item = nextDraft.floors.find((entry) => entry.number === floor);
    setFloorLabel(item?.label ?? `Floor ${floor}`); setWidth(item ? String(item.width_m) : "50"); setHeight(item ? String(item.height_m) : "35");
  }
  const help = mode === "path" ? startArea ? "Click the destination area (or click empty space to add a turn)." : "Click the starting area, then click the destination area." : "Drag any area to move it, or drag its corners to resize.";

  return <section id="store-map" className={styles.panel} aria-labelledby="store-map-title">
    <header className={styles.header}><div><p>OPERATIONS MAP</p><h2 id="store-map-title">{editing ? "Edit your floor plan" : "Store floor plan"}</h2></div><div className={styles.headerActions}>{editing ? <><span>Unsaved map draft</span><button type="button" disabled={busy} onClick={() => { setEditing(false); onEditingChange?.(false); setMode("select"); setStartArea(""); setPoints([]); setError(""); }}>Discard</button><button type="button" className={styles.primary} disabled={busy || !!startArea} onClick={async () => { try { const normalized: StoreLayout = { ...draft, areas: draft.areas.map((a) => ({ ...a, access: { x: Math.max(a.x, Math.min(a.x + a.width, a.access.x)), y: Math.max(a.y, Math.min(a.y + a.height, a.access.y)) } })) }; validateLayout(normalized); if (await post({ action: "save", layout: normalized })) { setEditing(false); onEditingChange?.(false); } } catch (problem) { setError(problem instanceof Error ? problem.message : "Invalid map."); } }}>{busy ? "Saving…" : "Save floor plan"}</button></> : <button type="button" onClick={editMap}>Edit floor plan</button>}</div></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.toolbar}><div role="group" aria-label="Map floor">{floors.map((item) => <button key={item.number} type="button" aria-pressed={floor === item.number} onClick={() => changeFloor(item.number)}>{item.label}{stopAreas.some((area) => area.floor === item.number) && <i aria-label="Pickup on this floor" />}</button>)}</div>{editing && <div role="group" aria-label="Map tools"><button type="button" className={styles.primary} onClick={() => addArea()}>+ Add area</button><button type="button" onClick={() => { const generated = buildCatalogLayout(); setDraft(generated); const first = generated.areas.find((a) => a.floor === floor) ?? generated.areas[0]; if (first) { setFloor(first.floor); setSelectedId(first.id); } }}>Auto-build from catalog</button><button type="button" aria-pressed={mode === "select"} onClick={() => { setMode("select"); setStartArea(""); setPoints([]); }}>Move areas</button><button type="button" aria-pressed={mode === "path"} onClick={() => { setMode(mode === "path" ? "select" : "path"); setStartArea(""); setPoints([]); }}>{mode === "path" ? "Cancel connect" : "Connect areas"}</button></div>}</div>
    {editing && <p className={styles.instructions}>{help}</p>}
    <div className={`${styles.layout} ${editing && !currentFloor ? styles.setupLayout : ""}`}><div className={styles.mapColumn}>
      <FloorPlan layout={layout} floor={floor} staff={editing ? [] : feed.staff} selectedArea={selectedId} selectedPath={selectedPath} pickupAreas={pickupAreas} pinnedAreas={pinnedAreas} routePaths={editing ? [] : nearest?.route.paths ?? []} nearestId={nearest?.user_id} mode={editing ? mode : "select"} draftPath={points} onAreaSelect={selectArea} onPathSelect={editing ? (id) => { setSelectedPath(id); setSelectedId(""); } : undefined} onPoint={(point) => { if (startArea) setPoints((previous) => [...previous, point]); }} onDraw={addArea} onAreaChange={editing ? (id, patch) => updateArea(patch, id) : undefined} />
      {!editing && <div className={styles.legend}><span><i className={styles.staffDot} />Reported staff area</span><span><i className={styles.pickupDot} />Pickup area</span><span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: "#E53935", marginRight: 6 }} />Product location pin</span><span><i className={styles.routeLine} />Walking route</span></div>}
      {!saved.areas.length && !editing && <div className={styles.setup}><h3>Build the map of your actual store</h3><p>Auto-generate sections from your product catalog with location pins, or draw your custom floor plan manually.</p><div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}><button type="button" className={styles.primary} disabled={busy} onClick={() => void autoBuildAndSave()}>{busy ? "Generating…" : "Auto-build from products"}</button><button type="button" onClick={editMap}>Set up store map manually</button></div></div>}
    </div><aside className={styles.inspector} aria-label={editing ? "Map editor" : "Map details"}>
      {editing ? <>
        {selected && <section className={styles.settings}><h3>Area details</h3><div className={styles.form}>
          <label>Area name<input value={selected.name} onChange={(event) => updateArea({ name: event.target.value })} /></label>
          <label>Link item section<select value={selected.section} onChange={(event) => updateArea({ section: event.target.value, name: selected.name === "New area" ? event.target.value || selected.name : selected.name })}><option value="">No item section</option>{feed.floors.find((item) => item.number === floor)?.sections.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>Area type<select value={selected.kind} onChange={(event) => updateArea({ kind: event.target.value as MapArea["kind"] })}><option value="section">Item section</option><option value="entrance">Entrance</option><option value="stairs">Stairs</option><option value="lift">Lift</option><option value="desk">Service desk</option><option value="other">Other</option></select></label>
          <details className={styles.advanced}><summary>Exact position &amp; size</summary><div className={styles.form}><div className={styles.two}>{[["Left (%)", "x", 10], ["Top (%)", "y", 6.5], ["Width (%)", "width", 10], ["Height (%)", "height", 6.5]].map(([label, field, divisor]) => <label key={String(field)}>{label}<input type="number" step="0.1" min="0" max="100" value={Number((selected[field as "x" | "y" | "width" | "height"] / Number(divisor)).toFixed(1))} onChange={(event) => updateArea({ [String(field)]: Number(event.target.value) * Number(divisor) })} /></label>)}</div>
          <p>Blue dot on the map sets where staff enter this area.</p><div className={styles.two}><label>Access X (%)<input type="number" step="0.1" min="0" max="100" value={Number((selected.access.x / 10).toFixed(1))} onChange={(event) => updateArea({ access: { ...selected.access, x: Number(event.target.value) * 10 } })} /></label><label>Access Y (%)<input type="number" step="0.1" min="0" max="100" value={Number((selected.access.y / 6.5).toFixed(1))} onChange={(event) => updateArea({ access: { ...selected.access, y: Number(event.target.value) * 6.5 } })} /></label></div>
</div></details>
          <button type="button" className={styles.danger} onClick={() => { setDraft((previous) => ({ ...previous, areas: previous.areas.filter((area) => area.id !== selected.id), paths: previous.paths.filter((path) => path.from !== selected.id && path.to !== selected.id) })); setSelectedId(""); }}>Delete area</button>
        </div></section>}
        {selected && ["stairs", "lift"].includes(selected.kind) && <section className={styles.settings}><h3>Connect another floor</h3><form className={styles.form} onSubmit={(event) => { event.preventDefault(); setDraft((previous) => ({ ...previous, paths: [...previous.paths, { id: uid(), from: selected.id, to: transitionTo, points: [], transition_m: Number(transitionDistance) }] })); setTransitionTo(""); setTransitionDistance(""); }}><label>Matching stairs or lift<select required value={transitionTo} onChange={(event) => setTransitionTo(event.target.value)}><option value="">Choose area on another floor</option>{draft.areas.filter((area) => area.floor !== selected.floor && area.kind === selected.kind).map((area) => <option key={area.id} value={area.id}>{area.name} · Floor {area.floor}</option>)}</select></label><label>Travel distance (metres)<input required type="number" min="0.1" step="0.1" value={transitionDistance} onChange={(event) => setTransitionDistance(event.target.value)} /></label><button type="submit">Connect floors</button></form></section>}
        {selectedPath && <section className={styles.settings}><h3>Selected walkway</h3><p>Remove this walkway if you want to redraw it.</p><button type="button" className={styles.danger} onClick={() => { setDraft((previous) => ({ ...previous, paths: previous.paths.filter((path) => path.id !== selectedPath) })); setSelectedPath(""); }}>Remove walkway</button></section>}
        {!selected && !selectedPath && <section className={styles.settings}><h3>Quick steps</h3><p>1. Click <strong>+ Add area</strong> and drag it into place.</p><p>2. Click an area to name it and link its items.</p><p>3. Click <strong>Connect areas</strong> to draw walkways.</p></section>}
        <details className={styles.settings}><summary>Floor size · {currentFloor ? `${currentFloor.width_m} m × ${currentFloor.height_m} m` : "50 m × 35 m"}</summary><div className={styles.form}>
          <label>Floor name<input value={currentFloor?.label ?? floorLabel} onChange={(event) => { setFloorLabel(event.target.value); if (event.target.value.trim()) updateFloor({ label: event.target.value }); }} /></label>
          <div className={styles.two}><label>Width (m)<input type="number" min="1" max="2000" step="0.5" value={currentFloor?.width_m ?? (width || 50)} onChange={(event) => { setWidth(event.target.value); const val = Number(event.target.value); if (val > 0) updateFloor({ width_m: val }); }} /></label><label>Height (m)<input type="number" min="1" max="2000" step="0.5" value={currentFloor?.height_m ?? (height || 35)} onChange={(event) => { setHeight(event.target.value); const val = Number(event.target.value); if (val > 0) updateFloor({ height_m: val }); }} /></label></div>
        </div></details>
      </> : <>
        <section className={styles.recommendation}><span>{focus === "area" ? "NEAREST TO SELECTED AREA" : "RECOMMENDED PICKUP ROUTE"}</span><h3>{nearest?.full_name ?? (saved.areas.length ? "No connected staff route" : "Map setup required")}</h3>{nearest ? <><p>{nearest.area_name} · {nearest.active_requests} active requests</p><strong>{nearest.route.first_distance_m < 0.1 ? "Already in pickup area" : `${nearest.route.first_distance_m.toFixed(1)} m to first pickup`}</strong><p>Collection route: {nearest.route.total_distance_m.toFixed(1)} m along your saved paths.</p><ol>{nearest.route.areas.map((id, index) => <li key={`${id}-${index}`}>{saved.areas.find((area) => area.id === id)?.name}</li>)}</ol></> : <p>Map pickup sections, place available staff in an area, and connect walking paths. Unknown or unreachable positions are excluded.</p>}</section>
        <section className={styles.settings}>
          <h3>{selected?.name ?? "Select an area on the map"}</h3>
          {selected ? (
            <>
              <p>{selected.section ? `Item section: ${selected.section}` : `${selected.kind} (no item section linked)`} · Floor {selected.floor}</p>
              {(() => {
                const here = feed.staff.filter((person) => person.area_id === selected.id);
                return here.length > 0 ? (
                  <div style={{ display: "grid", gap: "0.45rem", marginTop: "0.6rem" }}>
                    <strong style={{ fontSize: "0.82rem" }}>Detected staff in this area</strong>
                    {here.map((person) => (
                      <div key={person.user_id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", padding: "0.45rem 0.6rem", border: "1px solid var(--sa-border)", borderRadius: 8 }}>
                        <span>{person.full_name}</span>
                        <span style={{ color: person.eligible ? "var(--sa-green)" : "var(--sa-text-muted)" }}>{person.availability}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: "0.82rem", color: "var(--sa-text-muted)", marginTop: "0.4rem" }}>No staff currently detected in this area.</p>
                );
              })()}
            </>
          ) : (
            <p style={{ fontSize: "0.82rem", color: "var(--sa-text-muted)" }}>Click an area on the map to inspect its items and detected staff.</p>
          )}
        </section>
        {selected && <section className={styles.inventory}><h3>Items in this area <span>{inventory.length}</span></h3>{inventory.length ? inventory.map((item) => <div key={item.product_id}><strong>{item.name}</strong><span>{item.aisle} · {item.shelf} · {item.stock} in stock</span></div>) : <p>Link this area to an item section in the editor.</p>}</section>}
      </>}
    </aside></div>
    {!editing && <p className={styles.caption}>Staff positions are manually reported areas. Distances follow the dimensions and paths you save. Between multiple pickups, the itinerary uses the next closest reachable stop.</p>}
  </section>;
}
