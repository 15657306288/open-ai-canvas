import { expect, test } from "bun:test";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { markCanvasGenerationLayoutMotion, reflowCanvasGenerationLayout } from "@/lib/canvas/canvas-media-reflow";
import { createCanvasNodeResizeMotion } from "@/lib/canvas/canvas-node-resize-motion";
import { canvasSelectionGenerationTargets, canvasSelectionVideoReadiness } from "@/lib/canvas/canvas-selection-generation";
import { applyFrameDrop } from "@/lib/canvas/canvas-frame";

function node(id: string, type: CanvasNodeType, x: number, y: number, width: number, height: number, options: Partial<CanvasNodeData> = {}): CanvasNodeData {
    return { id, type, title: id, position: { x, y }, width, height, ...options };
}

test("generated scene images leave room for titles and push lower board sections with their backplates", () => {
    const scene = node("scene", CanvasNodeType.Frame, 0, 0, 408, 500, { title: "资产 · 场景" });
    const first = node("first", CanvasNodeType.Image, 24, 60, 360, 203, { parentId: scene.id, metadata: { assetCategory: "environment" } });
    const second = node("second", CanvasNodeType.Image, 24, 295, 360, 203, { parentId: scene.id });
    const act = node("act", CanvasNodeType.Frame, 0, 580, 460, 575);
    const image = node("image", CanvasNodeType.Image, 24, 640, 400, 225, { title: "S01 · 关键帧", parentId: act.id });
    const video = node("video", CanvasNodeType.Video, 24, 881, 400, 225, { title: "S01 · 视频", parentId: act.id });
    const unrelated = node("unrelated", CanvasNodeType.Text, -700, 200, 400, 300);
    const baseline = [scene, first, second, act, image, video, unrelated];
    const expanded = { ...first, height: 430, metadata: { ...first.metadata, content: "scene.webp" } };
    const result = reflowCanvasGenerationLayout(baseline, [scene, expanded, second, act, image, video, unrelated]);
    expect(result[2].position.y - (result[1].position.y + result[1].height)).toBeGreaterThanOrEqual(48);
    expect(result[0].height).toBeGreaterThanOrEqual(result[2].position.y + result[2].height + 24);
    expect(result[3].position.y - result[0].height).toBeGreaterThanOrEqual(48);
    expect(result[4].position.y - image.position.y).toBe(result[3].position.y - act.position.y);
    expect(result[6]).toBe(unrelated);
    expect(reflowCanvasGenerationLayout(result, [...result])).toEqual(result);
});

test("initial storyboard gaps leave space for headers and preserve its grid", () => {
    const frame = node("frame", CanvasNodeType.Frame, 0, 0, 888, 552);
    const shots = [0, 1].flatMap((column) => [
        node("image" + column, CanvasNodeType.Image, 24 + column * 432, 60, 400, 225, { title: `S0${column + 1} · 关键帧`, parentId: frame.id }),
        node("video" + column, CanvasNodeType.Video, 24 + column * 432, 301, 400, 225, { title: `S0${column + 1} · 视频`, parentId: frame.id }),
    ]);
    const [backplate, a, b, c, d] = reflowCanvasGenerationLayout([], [frame, ...shots]);
    expect(b.position.y - a.position.y - a.height).toBe(48);
    expect(b.position.y).toBe(d.position.y);
    expect(a.position.x).toBe(b.position.x);
    expect(c.position.x - a.position.x - a.width).toBe(32);
    expect(backplate.height).toBeGreaterThanOrEqual(b.position.y + b.height + 24);
});

test("an unbound shot grid clears an old asset frame without breaking its columns", () => {
    const frame = node("props", CanvasNodeType.Frame, 260, 0, 430, 560, { title: "资产 · 道具" });
    const prop = node("prop", CanvasNodeType.Image, 284, 60, 360, 475, { parentId: frame.id, metadata: { assetCategory: "prop" } });
    const shots = [0, 1].flatMap((col) => [
        node("shot-" + col, CanvasNodeType.Image, 40 + col * 432, 460, 400, 225, { title: `S0${col + 1} · 关键帧` }),
        node("video-" + col, CanvasNodeType.Video, 40 + col * 432, 700, 400, 225, { title: `S0${col + 1} · 视频` }),
    ]);
    const fixed = node("fixed", CanvasNodeType.Text, -480, 0, 400, 300, { metadata: { locked: true } });
    const [placedFrame, , a, b, c, d, stillFixed] = reflowCanvasGenerationLayout([], [frame, prop, ...shots, fixed]);
    expect(placedFrame.position).toEqual(frame.position);
    expect(a.position.y - placedFrame.position.y - placedFrame.height).toBe(48);
    expect(c.position.x - a.position.x).toBe(432);
    expect(c.position.y).toBe(a.position.y);
    expect(d.position.y).toBe(b.position.y);
    expect(stillFixed).toBe(fixed);
});

test("dragging a group member onto blank space expands the existing frame", () => {
    const frame = node("group", CanvasNodeType.Frame, 0, 0, 480, 240, { metadata: { frame: { collapsed: false, color: "slate", expandedWidth: 480, expandedHeight: 240 } } });
    const moved = node("moved", CanvasNodeType.Image, 550, -30, 220, 110, { parentId: frame.id });
    const sibling = node("sibling", CanvasNodeType.Text, 30, 80, 160, 100, { parentId: frame.id });
    const [expanded, child, stillSibling] = applyFrameDrop([frame, moved, sibling], new Set([moved.id]), null, true);
    expect(expanded.position).toEqual({ x: 0, y: -90 });
    expect(expanded.width).toBe(794);
    expect(expanded.metadata?.frame?.color).toBe("slate");
    expect(child.parentId).toBe(frame.id);
    expect(stillSibling).toBe(sibling);
});

test("selection excludes completed media and waits for an explicitly referenced frame", () => {
    const image = node("image", CanvasNodeType.Image, 0, 0, 400, 225, { metadata: { prompt: "a scene" } });
    const video = node("video", CanvasNodeType.Video, 0, 300, 400, 225, { metadata: { prompt: "a shot", videoStartFrameNodeId: image.id } });
    const completed = { ...image, id: "completed", metadata: { ...image.metadata, storageKey: "result.webp" } };
    const nodes = [image, video, completed];
    const selected = new Set(nodes.map((item) => item.id));
    const byId = new Map(nodes.map((item) => [item.id, item]));
    expect(canvasSelectionGenerationTargets(nodes, selected).map((item) => item.id)).toEqual(["image", "video"]);
    expect(canvasSelectionVideoReadiness(video, byId, new Set([image.id]))).toBe("waiting");
    expect(canvasSelectionVideoReadiness(video, byId, new Set())).toBe("missing");
    byId.set(image.id, { ...completed, id: image.id });
    expect(canvasSelectionVideoReadiness(video, byId, new Set())).toBe("ready");
});

test("auto-layout animates the backplate and the moved media without changing saved geometry", () => {
    const animations: Array<(progress: number) => void> = [];
    const motion = createCanvasNodeResizeMotion((update) => {
        animations.push(update);
        return () => {};
    });
    const frame = node("frame", CanvasNodeType.Frame, 0, 0, 480, 240);
    const image = node("photo", CanvasNodeType.Image, 24, 80, 400, 225, { metadata: { content: "scene.webp" } });
    const nextFrame = { ...frame, height: 490 };
    const nextImage = { ...image, position: { ...image.position, y: 180 } };
    markCanvasGenerationLayoutMotion(nextFrame);
    markCanvasGenerationLayoutMotion(nextImage);
    motion.sync([frame, image], true);
    motion.sync([nextFrame, nextImage], true);
    for (const update of animations) update(0.5);
    expect(motion.resolveNode(nextFrame).height).toBe(365);
    expect(motion.resolveNode(nextImage).position.y).toBe(130);
    expect(nextImage.position.y).toBe(180);
    motion.sync([nextFrame, nextImage], false);
    expect(motion.resolveNode(nextFrame).height).toBe(490);
});
