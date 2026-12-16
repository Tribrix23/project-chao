// Coordinates describe the administrator's floor plan, not device GPS positions.
export interface MapPoint { x: number; y: number }
export interface MapFloor { number: number; label: string; width_m: number; height_m: number }
export interface MapArea { id: string; floor: number; name: string; section: string; kind: "section" | "entrance" | "stairs" | "lift" | "desk" | "other"; x: number; y: number; width: number; height: number; access: MapPoint }
export interface MapPath { id: string; from: string; to: string; points: MapPoint[]; transition_m: number | null }
export interface StoreLayout { revision: number; floors: MapFloor[]; areas: MapArea[]; paths: MapPath[] }
export const emptyLayout = (): StoreLayout => ({ revision: 0, floors: [], areas: [], paths: [] });
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 650;

export function validateLayout(raw: unknown): StoreLayout {
  if (!raw || typeof raw !== "object") throw new Error("Invalid map.");
  const data = raw as StoreLayout;
  if (!Number.isInteger(data.revision) || data.revision < 0 || !Array.isArray(data.floors) || !Array.isArray(data.areas) || !Array.isArray(data.paths) || data.floors.length > 20 || data.areas.length > 150 || data.paths.length > 400) throw new Error("The map is invalid or too large.");
  const text = (value: unknown, max = 80) => typeof value === "string" && value.length <= max;
  const coordinate = (p: MapPoint) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= MAP_WIDTH && p.y >= 0 && p.y <= MAP_HEIGHT;
  const ids = new Set<string>();
  for (const floor of data.floors) {
    if (!Number.isInteger(floor.number) || floor.number < 0 || floor.number > 100 || !text(floor.label) || !floor.label.trim() || !Number.isFinite(floor.width_m) || !Number.isFinite(floor.height_m) || floor.width_m <= 0 || floor.height_m <= 0 || floor.width_m > 2000 || floor.height_m > 2000 || ids.has(`f:${floor.number}`)) throw new Error("Every floor needs a unique number and its actual width and height in metres.");
    ids.add(`f:${floor.number}`);
  }
  const sections = new Set<string>();
  for (const area of data.areas) {
    if (!text(area.id) || !area.id || ids.has(area.id) || !text(area.name) || !area.name.trim() || !text(area.section, 120) || !["section", "entrance", "stairs", "lift", "desk", "other"].includes(area.kind) || !data.floors.some((floor) => floor.number === area.floor) || !coordinate(area) || !Number.isFinite(area.width) || !Number.isFinite(area.height) || area.width < 8 || area.height < 8 || area.x + area.width > MAP_WIDTH || area.y + area.height > MAP_HEIGHT || !coordinate(area.access)) throw new Error("Each area needs a name, a valid floor, bounds, and an access point.");
    if (area.access.x < area.x || area.access.x > area.x + area.width || area.access.y < area.y || area.access.y > area.y + area.height) throw new Error("An area's access point must be inside or on its boundary.");
    if (area.section) { const key = `${area.floor}:${area.section}`; if (sections.has(key)) throw new Error("An item section can be linked to only one area on each floor."); sections.add(key); }
    ids.add(area.id);
  }
  const links = new Set<string>();
  for (const path of data.paths) {
    const from = data.areas.find((area) => area.id === path.from);
    const to = data.areas.find((area) => area.id === path.to);
    if (!text(path.id) || !path.id || ids.has(path.id) || !from || !to || from.id === to.id || !Array.isArray(path.points) || path.points.length > 100) throw new Error("A path must connect two existing, different areas.");
    const key = [path.from, path.to].sort().join("|"); if (links.has(key)) throw new Error("These areas are already connected."); links.add(key);
    if (from.floor !== to.floor) {
      if (!["stairs", "lift"].includes(from.kind) || from.kind !== to.kind || !Number.isFinite(path.transition_m) || path.transition_m! <= 0 || path.transition_m! > 2000 || path.points.length !== 0) throw new Error("Floor connections must join matching stairs or lifts, with their measured travel distance.");
    } else {
      if (path.transition_m !== null || path.points.length < 2 || path.points.some((point) => !coordinate(point))) throw new Error("Draw the walkable path between the area's access points.");
      const first = path.points[0], last = path.points[path.points.length - 1];
      if (first.x !== from.access.x || first.y !== from.access.y || last.x !== to.access.x || last.y !== to.access.y || pathLength(data, path) <= 0) throw new Error("Paths must start and end at the areas' access points.");
    }
    ids.add(path.id);
  }
  // Drop unrelated incoming fields rather than persisting arbitrary payloads.
  return { revision: data.revision, floors: data.floors.map(({ number, label, width_m, height_m }) => ({ number, label: label.trim(), width_m, height_m })), areas: data.areas.map(({ id, floor, name, section, kind, x, y, width, height, access }) => ({ id, floor, name: name.trim(), section, kind, x, y, width, height, access: { x: access.x, y: access.y } })), paths: data.paths.map(({ id, from, to, points, transition_m }) => ({ id, from, to, points: points.map(({ x, y }) => ({ x, y })), transition_m })) };
}

export function pathLength(layout: StoreLayout, path: MapPath) {
  if (path.transition_m !== null) return path.transition_m;
  const floor = layout.floors.find((floor) => floor.number === layout.areas.find((area) => area.id === path.from)?.floor);
  if (!floor) return Infinity;
  return path.points.slice(1).reduce((sum, point, index) => sum + Math.hypot((point.x - path.points[index].x) * floor.width_m / MAP_WIDTH, (point.y - path.points[index].y) * floor.height_m / MAP_HEIGHT), 0);
}

export function shortestPath(layout: StoreLayout, start: string, end: string) {
  if (!layout.areas.some((area) => area.id === start) || !layout.areas.some((area) => area.id === end)) return null;
  const distances = new Map<string, number>([[start, 0]]), previous = new Map<string, { area: string; path: string }>(), remaining = new Set(layout.areas.map((area) => area.id));
  while (remaining.size) {
    const current = [...remaining].sort((a, b) => (distances.get(a) ?? Infinity) - (distances.get(b) ?? Infinity))[0];
    const distance = distances.get(current) ?? Infinity;
    if (!Number.isFinite(distance)) break;
    remaining.delete(current); if (current === end) break;
    for (const path of layout.paths.filter((path) => path.from === current || path.to === current)) {
      const next = path.from === current ? path.to : path.from;
      const candidate = distance + pathLength(layout, path);
      if (remaining.has(next) && candidate < (distances.get(next) ?? Infinity)) { distances.set(next, candidate); previous.set(next, { area: current, path: path.id }); }
    }
  }
  if (!distances.has(end)) return null;
  const areas = [end], paths: string[] = [];
  let cursor = end;
  while (cursor !== start) { const prior = previous.get(cursor); if (!prior) return null; areas.unshift(prior.area); paths.unshift(prior.path); cursor = prior.area; }
  return { distance_m: distances.get(end)!, areas, paths };
}

export function pickupRoute(layout: StoreLayout, start: string, targets: string[]) {
  const remaining = new Set(targets); if (!remaining.size || !layout.areas.some((area) => area.id === start)) return null;
  // Rank staff by shortest walk to a pickup. Build the subsequent collection
  // itinerary using nearest-next stops, without claiming a globally optimal tour.
  let current = start, total = 0, first = 0;
  const paths: string[] = [], areas = [start], pickups: string[] = [];
  while (remaining.size) {
    const options = [...remaining].map((target) => ({ target, route: shortestPath(layout, current, target) })).filter((entry) => entry.route !== null).sort((a, b) => a.route!.distance_m - b.route!.distance_m || a.target.localeCompare(b.target));
    if (!options.length) return null;
    const { target, route } = options[0];
    if (!pickups.length) first = route!.distance_m;
    total += route!.distance_m; paths.push(...route!.paths); areas.push(...route!.areas.slice(1)); pickups.push(target); remaining.delete(target); current = target;
  }
  return { first_distance_m: first, total_distance_m: total, paths, areas, pickups };
}
