import { describe, expect, it, vi } from "vitest";
import { createChapters } from "~/lib/ressel-chapters";
import type { ResselMap } from "~/lib/ressel";
import type { StoryScene } from "~/components/StoryMap.vue";

const base: StoryScene = { id: "chapter", mode: "jump", camera: { center: [0, 0], zoom: 10 }, theme: "dark" };
const free = { x: 12, y: 130, width: 360, height: 160 };
const geometry = Array.from({ length: 8 }, (_, i) => ({ lng: -74 + i * 0.001, lat: 40 }));
function setup() {
  const camera = { frame: vi.fn(), jump: vi.fn(), ease: vi.fn(), setCovered: vi.fn() };
  const marker = { remove: vi.fn() };
  const stroke = { set: vi.fn(), remove: vi.fn(), setLook: vi.fn() };
  const attach = vi.fn((_node: HTMLElement) => marker);
  const overlay = vi.fn(() => stroke);
  const chapters = createChapters({ camera, attach, overlay } as unknown as ResselMap);
  return { chapters, camera, marker, stroke, attach, overlay };
}

describe("Ressel chapter scenes", () => {
  it("draws the selected route in full, but frames only the walk and start of the ride on a phone", () => {
    const { chapters, camera, marker, stroke, overlay } = setup();
    const plan = {
      request: { waypoints: [{ coordinate: geometry[0] }, { coordinate: geometry.at(-1) }] },
      trips: [
        { id: "a", segments: [{ mode: "walking", geometry }, { mode: "transit", geometry, lineColor: "00ff80" }] },
        { id: "b", segments: [{ mode: "cycling", geometry }] },
      ],
    };
    const scene: StoryScene = { ...base, trips: { plan, free, frame: "first-leg", show: ["a"], reveal: 200 } };
    chapters.update(scene, true);
    expect(camera.frame).toHaveBeenCalledWith(expect.arrayContaining([{ lon: -74, lat: 40 }]), expect.objectContaining({ bearing: 0 }));
    expect(camera.frame.mock.calls[0]![0]).toHaveLength(10);
    expect(camera.setCovered).toHaveBeenCalledWith(expect.objectContaining({ left: 12, top: 130 }), { move: false });
    expect(camera.jump).toHaveBeenCalledOnce();
    expect(camera.ease).not.toHaveBeenCalled();
    expect(overlay).toHaveBeenCalledTimes(2);
    expect(overlay).toHaveBeenLastCalledWith("story-route-1", expect.objectContaining({ lines: expect.objectContaining({ color: "#00ff80" }) }));
    expect(stroke.set.mock.calls[1]![0].features[0].geometry.coordinates).toHaveLength(8);
    chapters.update(scene, true);
    expect(overlay).toHaveBeenCalledTimes(2);
    chapters.update(base, true);
    expect(stroke.remove).toHaveBeenCalledTimes(2);
    expect(marker.remove).toHaveBeenCalledTimes(2);
  });

  it("reveals a route by trimming its line, then cancels drawing on exit", () => {
    const { chapters, overlay, stroke } = setup();
    const plan = { trips: [{ id: "a", segments: [{ mode: "driving", geometry }] }] };
    const raf = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(123);
    const cancel = vi.spyOn(window, "cancelAnimationFrame");
    try {
      chapters.update({ ...base, trips: { plan, free, show: ["a"], reveal: 200 } }, false);
      expect(overlay).toHaveBeenCalledWith("story-route-0", expect.objectContaining({ lines: expect.objectContaining({ trim: [0, 1] }) }));
      raf.mock.calls[0]![0](performance.now() + 500);
      expect(stroke.setLook).toHaveBeenCalledOnce();
      expect(stroke.set).toHaveBeenCalledOnce();
      chapters.update(base, false);
      expect(cancel).toHaveBeenCalledWith(123);
      expect(stroke.remove).toHaveBeenCalledOnce();
    } finally {
      raf.mockRestore();
      cancel.mockRestore();
    }
  });

  it("raises the focused place without moving the camera or recreating markers", () => {
    const { chapters, camera, marker, attach } = setup();
    const places = [{ id: "park", geometry: { value: { center: geometry[0] } }, icon: { icon: "park", category: "park" } }];
    const found = { places, free, center: [-74, 40] as [number, number], hovered: null };
    chapters.update({ ...base, places: found }, false);
    chapters.update({ ...base, places: { ...found, hovered: "park" } }, false);
    expect(camera.ease).toHaveBeenCalledOnce();
    expect(attach).toHaveBeenCalledOnce();
    expect(attach.mock.calls[0]![0].style.zIndex).toBe("2");
    chapters.destroy();
    expect(marker.remove).toHaveBeenCalledOnce();
  });
});
