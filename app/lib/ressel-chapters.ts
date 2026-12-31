import { h, render } from "vue";
import { Armchair, Banknote, Bike, Droplet, MapPin, Toilet, Trees } from "lucide-vue-next";
import type { StoryScene, StoryTrips, StoryPlaces } from "~/components/StoryMap.vue";
import type { EmbedRect } from "./embed-protocol";
import type { ResselMap, ResselPosition, ResselOverlayLook } from "./ressel";

type Point = { lng: number; lat: number };
interface Segment {
  mode: string;
  lineColor?: string;
  geometry?: Point[];
}

const position = (p: Point): ResselPosition => ({ lon: p.lng, lat: p.lat });
const valid = (p?: Point): p is Point => !!p && Number.isFinite(p.lng) && Number.isFinite(p.lat);

// Keep the route running along the open strip, choosing the direction nearer north-up.
function alignment(points: ResselPosition[], wide: boolean) {
  const a = points[0]!, b = points[points.length - 1]!;
  const east = (b.lon - a.lon) * Math.cos((a.lat + b.lat) * Math.PI / 360);
  const travel = Math.atan2(east, b.lat - a.lat) * 180 / Math.PI;
  return ((travel + (wide ? 360 : 450)) % 180) - 90;
}

function routeLook(segment: Segment, order: number): ResselOverlayLook {
  const colors = {
    walking: ["#00a9ff", "#0069c2"],
    driving: ["#9588ff", "#5e48c8"],
    cycling: ["#7ca06a", "#426330"],
    biking: ["#7ca06a", "#426330"],
  }[segment.mode] ?? ["#c1a57b", "#80663e"];
  const line = segment.lineColor?.replace(/^#/, "");
  const transit = line && /^[0-9a-f]{6}$/i.test(line);
  return {
    slot: "label", order,
    lines: {
      color: transit ? "#" + line : colors[0]!, casing: transit ? "#343343" : colors[1]!,
      width: 6, casingWidth: 1, cap: "round",
    },
  };
}

const icons = { "drinking-water": Droplet, bicycle: Bike, toilet: Toilet, "picnic-site": Armchair, commercial: Banknote, park: Trees };
const categories = { park: "#5a7e47", sport_and_leisure: "#0089e9", commercial_services: "#7965f0" };

export function createChapters(map: ResselMap) {
  let previous: StoryTrips | StoryPlaces | undefined;
  let layout = "";
  let frame = 0;
  const remove: Array<() => void> = [];
  const pins = new Map<string, HTMLElement>();

  function destroy() {
    cancelAnimationFrame(frame);
    for (const clear of remove.splice(0)) clear();
    pins.clear();
    previous = undefined;
  }

  function fit(points: ResselPosition[], free: EmbedRect | null, pitch: number, ms: number, turn: boolean, onlyIfOut = false) {
    if (!points.length) return;
    const { innerWidth: w, innerHeight: h } = window;
    const box = free ?? { x: 0, y: 0, width: w, height: h };
    const margin = Math.min(40, box.width * 0.1, box.height * 0.16);
    if (onlyIfOut && points.every((point) => {
      const p = map.project(point);
      return p && p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
    })) return;
    map.camera.setCovered({
      top: box.y, left: box.x,
      bottom: Math.max(0, h - box.y - box.height), right: Math.max(0, w - box.x - box.width),
    }, { move: false });
    const camera = map.camera.frame(points, {
      pitch, margin, maxZoom: 16.5, bearing: turn ? alignment(points, box.width >= box.height) : 0,
    });
    if (ms) void map.camera.ease(camera, { seconds: ms / 1000 });
    else map.camera.jump(camera);
  }

  function pin(at: ResselPosition, color: string, icon?: typeof MapPin, id?: string) {
    const root = document.createElement("div");
    const face = document.createElement("div");
    root.append(face);
    const size = icon ? 28 : 16;
    face.style.cssText = `display:grid;place-items:center;background:${color};color:white;border:3px solid white;border-radius:50%;width:${size}px;height:${size}px;box-shadow:0 1px 5px #0006`;
    if (id) pins.set(id, root);
    if (icon) render(h(icon, { size: 15, strokeWidth: 2.5 }), face);
    const marker = map.attach(root, { at, anchor: "center" });
    remove.push(() => { marker.remove(); render(null, face); });
  }

  function focus(id: string | null) {
    for (const [key, root] of pins) {
      root.style.zIndex = key === id ? "2" : "1";
      (root.firstElementChild as HTMLElement).style.transform = key === id ? "translateY(-6px) scale(1.3)" : "";
    }
  }

  function places(found: StoryPlaces, ms: number) {
    const [lon, lat] = found.center;
    const points: ResselPosition[] = [{ lon, lat }];
    for (const place of found.places) {
      const center = (place.geometry as { value?: { center?: Point } })?.value?.center;
      if (!valid(center)) continue;
      const icon = place.icon as { icon: keyof typeof icons; category: keyof typeof categories };
      const at = position(center);
      points.push(at);
      pin(at, categories[icon?.category] ?? "#0089e9", icons[icon?.icon] ?? MapPin, place.id);
    }
    if (points.length < 3) points.push({ lon: lon - 0.002, lat: lat - 0.002 }, { lon: lon + 0.002, lat: lat + 0.002 });
    focus(found.hovered);
    fit(points, found.free, found.pitch ?? 32, ms, false);
  }

  function trips(t: StoryTrips, ms: number, samePlan: boolean, onlyIfOut: boolean) {
    const points: ResselPosition[] = [];
    let framed = false;
    let total = 0;
    const animate = !samePlan && ms > 0 && t.reveal !== undefined;
    const strokes: Array<(distance: number) => void> = [];
    for (const trip of t.plan.trips) {
      if (!t.show.includes(trip.id)) continue;
      for (const segment of (trip as { segments?: Segment[] }).segments ?? []) {
        const path = segment.geometry?.filter(valid).map(position);
        if (!path || path.length < 2) continue;
        if (!framed) {
          framed = t.frame === "first-leg" && segment.mode === "transit";
          points.push(...(framed ? path.slice(0, Math.max(2, Math.ceil(path.length / 4))) : path));
        }
        const i = strokes.length;
        const look = routeLook(segment, i);
        const trimmed = (share: number): ResselOverlayLook => ({ ...look, lines: { ...look.lines, trim: [share, 1] } });
        const overlay = map.overlay(`story-route-${i}`, animate ? trimmed(0) : look);
        overlay.set({ type: "FeatureCollection", features: [{
          type: "Feature", id: i, properties: {},
          geometry: { type: "LineString", coordinates: path.map(p => [p.lon, p.lat]) },
        }] });
        remove.push(() => overlay.remove());
        // The public trim range hides the untravelled part. Send the geometry once.
        const start = total;
        const k = Math.cos(path[0]!.lat * Math.PI / 180);
        for (let j = 1; j < path.length; j++) {
          const a = path[j - 1]!, b = path[j]!;
          total += Math.hypot((b.lon - a.lon) * k, b.lat - a.lat);
        }
        const length = total - start;
        let done = false;
        strokes.push(distance => {
          if (done || distance < start) return;
          done = distance >= start + length;
          overlay.setLook(done ? look : trimmed((distance - start) / length));
        });
      }
    }
    const stops = (t.plan.request as { waypoints?: { coordinate?: Point }[] })?.waypoints;
    const from = stops?.[0]?.coordinate, to = stops?.at(-1)?.coordinate;
    if (valid(from)) pin(position(from), "#0089e9");
    if (valid(to)) pin(position(to), "#b33c2c", MapPin);
    fit(points, t.free, t.pitch ?? 32, ms, true, onlyIfOut);
    if (animate) {
      const start = performance.now() + t.reveal!;
      function draw(now: number) {
        const progress = Math.min(1, (now - start) / 1100);
        if (progress >= 0) strokes.forEach(stroke => stroke(total * (1 - (1 - progress) ** 3)));
        if (progress < 1) frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    }
  }

  function update(scene: StoryScene, instant: boolean) {
    const next = scene.trips ?? scene.places;
    if (!next) {
      if (previous) destroy();
      return;
    }
    const key = JSON.stringify([next.free, next.pitch, window.innerWidth, window.innerHeight]);
    const samePlan = !!previous && "plan" in previous && previous.plan === scene.trips?.plan;
    const sameFrame = samePlan && key === layout && previous && "plan" in previous && previous.frame === scene.trips?.frame;
    if (sameFrame && previous && "plan" in previous && previous.show.join() === scene.trips!.show.join()) return;
    if (previous && "places" in previous && previous.places === scene.places?.places && key === layout) {
      if (previous.hovered !== scene.places.hovered) focus(scene.places.hovered);
      previous = next;
      return;
    }
    destroy();
    layout = key;
    previous = next;
    const ms = instant ? 0 : next.duration ?? 1400;
    if ("plan" in next) trips(next, ms, samePlan, !!sameFrame);
    else places(next, ms);
  }

  return { update, destroy };
}
