import { FRAME_HEADER_HEIGHT, isFrameNode, resizeCanvasFrameToChildren } from "./canvas-frame";
import { buildCanvasSpatialIndex, canvasNodeBounds, type CanvasSpatialBounds } from "./canvas-spatial-index";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export const GENERATION_LAYOUT_GAP_X = 32;
export const GENERATION_LAYOUT_GAP_Y = 48;
const FRAME_CONTENT_TOP = FRAME_HEADER_HEIGHT + GENERATION_LAYOUT_GAP_Y;
const BOARD_SHOT_TITLE = /^S\d+\s*·\s*(关键帧|视频)$/;
const animatedNodes = new WeakSet<CanvasNodeData>();

export const markCanvasGenerationLayoutMotion = (node: CanvasNodeData) => animatedNodes.add(node);
export const hasCanvasGenerationLayoutMotion = (node: CanvasNodeData) => animatedNodes.has(node);

function media(node: CanvasNodeData) {
    return node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Video;
}

function geometryChanged(before: CanvasNodeData, after: CanvasNodeData) {
    return before.width !== after.width || before.height !== after.height;
}

export function canvasMediaGeometryChanged(before: CanvasNodeData, after: CanvasNodeData) {
    return (
        media(after) &&
        geometryChanged(before, after) &&
        Boolean(after.metadata?.content || after.metadata?.storageKey) &&
        (before.metadata?.content !== after.metadata?.content ||
            before.metadata?.storageKey !== after.metadata?.storageKey ||
            before.metadata?.naturalWidth !== after.metadata?.naturalWidth ||
            before.metadata?.naturalHeight !== after.metadata?.naturalHeight)
    );
}

function move(node: CanvasNodeData, x: number, y: number) {
    return node.position.x === x && node.position.y === y ? node : { ...node, position: { x, y } };
}

type Entry = { original: CanvasNodeData; node: CanvasNodeData };

/** Preserve the existing rows and columns, extending only the gaps that are too small. */
function separate(entries: Entry[], axis: "x" | "y", gap: number) {
    const cross = axis === "x" ? "y" : "x";
    const size = axis === "x" ? "width" : "height";
    const crossSize = axis === "x" ? "height" : "width";
    const ordered = [...entries].sort((a, b) => a.original.position[axis] - b.original.position[axis]);
    for (const [index, entry] of ordered.entries()) {
        if (entry.node.metadata?.locked) continue;
        const start = entry.original.position[axis];
        let position = Math.max(entry.node.position[axis], start);
        for (let i = 0; i < index; i++) {
            const prior = ordered[i];
            // An existing axis offset must separate neighbors, never members of the same row/column.
            const offset = start - prior.original.position[axis];
            if (offset < Math.min(prior.original[size], entry.original[size]) * 0.55) continue;
            const overlaps = [true, false].some((original) => {
                const a = original ? prior.original : prior.node;
                const b = original ? entry.original : entry.node;
                return a.position[cross] < b.position[cross] + b[crossSize] && b.position[cross] < a.position[cross] + a[crossSize];
            });
            if (overlaps) position = Math.max(position, prior.node.position[axis] + prior.node[size] + gap);
        }
        entry.node = axis === "x" ? move(entry.node, position, entry.node.position.y) : move(entry.node, entry.node.position.x, position);
    }
}

function enclosingBounds(nodes: CanvasNodeData[]): CanvasSpatialBounds {
    const bounds = nodes.map(canvasNodeBounds);
    return {
        left: Math.min(...bounds.map((item) => item.left)),
        right: Math.max(...bounds.map((item) => item.right)),
        top: Math.min(...bounds.map((item) => item.top)),
        bottom: Math.max(...bounds.map((item) => item.bottom)),
    };
}

function nearbyPosition(block: CanvasSpatialBounds, occupied: CanvasSpatialBounds[]) {
    const { left, right, top, bottom } = block;
    const width = right - left;
    const height = bottom - top;
    const horizontal = occupied.filter((b) => top < b.bottom + GENERATION_LAYOUT_GAP_Y && bottom > b.top - GENERATION_LAYOUT_GAP_Y);
    if (!horizontal.some((b) => left < b.right + GENERATION_LAYOUT_GAP_X && right > b.left - GENERATION_LAYOUT_GAP_X)) return { x: 0, y: 0 };
    const vertical = occupied.filter((b) => left < b.right + GENERATION_LAYOUT_GAP_X && right > b.left - GENERATION_LAYOUT_GAP_X);
    const candidates = [
        { axis: "y", near: "top", far: "bottom", start: top, length: height, gap: GENERATION_LAYOUT_GAP_Y, obstacles: vertical },
        { axis: "x", near: "left", far: "right", start: left, length: width, gap: GENERATION_LAYOUT_GAP_X, obstacles: horizontal },
    ] as const;
    let best = { x: 0, y: 0 };
    let distance = Infinity;
    // Sweep each axis in both directions. Pick the closest clear edge while keeping the block intact.
    for (const { axis, near, far, start, length, gap, obstacles } of candidates) {
        for (const direction of [1, -1]) {
            const ordered = [...obstacles].sort((a, b) => (direction > 0 ? a[near] - b[near] : b[far] - a[far]));
            let position = start;
            for (const obstacle of ordered) {
                if (position < obstacle[far] + gap && position + length > obstacle[near] - gap) {
                    position = direction > 0 ? obstacle[far] + gap : obstacle[near] - gap - length;
                }
            }
            const delta = position - start;
            if (Math.abs(delta) >= distance) continue;
            distance = Math.abs(delta);
            best = axis === "x" ? { x: delta, y: 0 } : { x: 0, y: delta };
        }
    }
    return best;
}

/** Reflow generated media and its immediate layout peers without touching manual edits. */
export function reflowCanvasGenerationLayout(previous: CanvasNodeData[], next: CanvasNodeData[]) {
    if (previous === next) return next;
    const sameOrder = previous.length === next.length && previous.every((node, index) => node.id === next[index].id);
    const previousById = sameOrder ? undefined : new Map(previous.map((node) => [node.id, node]));
    const resized = new Set<string>();
    let insertedMedia = false;
    for (const [index, node] of next.entries()) {
        if (!media(node)) continue;
        const original = sameOrder ? previous[index] : previousById?.get(node.id);
        if (original === node) continue;
        if (!original) insertedMedia = true;
        else if (canvasMediaGeometryChanged(original, node)) resized.add(node.id);
    }
    if (!resized.size && !insertedMedia) return next;

    const before = previousById ?? new Map(previous.map((node) => [node.id, node]));
    const childrenByFrame = new Map<string, CanvasNodeData[]>();
    const byId = new Map(next.map((node) => [node.id, node]));
    const changed = new Map<string, CanvasNodeData>();
    const frames = next.filter(isFrameNode);
    const boardFrames = new Set<string>();
    for (const node of next) {
        if (!node.parentId) continue;
        const children = childrenByFrame.get(node.parentId) ?? [];
        children.push(node);
        childrenByFrame.set(node.parentId, children);
        if (media(node) && (BOARD_SHOT_TITLE.test(node.title) || (node.metadata?.assetCategory && /^资产\s*·/.test(byId.get(node.parentId)?.title ?? "")))) boardFrames.add(node.parentId);
    }
    for (const frame of frames) {
        const children = childrenByFrame.get(frame.id) ?? [];
        const isBoard = boardFrames.has(frame.id);
        if (!frame.metadata?.locked && !frame.metadata?.folder && children.some((node) => resized.has(node.id) || (isBoard && !before.has(node.id)))) {
            const topOffset = isBoard && !children.some((node) => node.metadata?.locked) ? Math.max(0, frame.position.y + FRAME_CONTENT_TOP - Math.min(...children.map((node) => node.position.y))) : 0;
            const entries = children.map((node) => ({
                original: before.get(node.id) ?? node,
                node: move(node, node.position.x, node.position.y + topOffset),
            }));
            separate(entries, "y", GENERATION_LAYOUT_GAP_Y);
            separate(entries, "x", GENERATION_LAYOUT_GAP_X);
            for (const { node } of entries) if (node !== byId.get(node.id)) changed.set(node.id, node);
            const fitted = resizeCanvasFrameToChildren(
                frame,
                entries.map(({ node }) => node),
            );
            if (fitted !== frame) changed.set(frame.id, fitted);
        }
    }

    const placed = (node: CanvasNodeData) => changed.get(node.id) ?? node;
    const isShot = (node: CanvasNodeData) => media(node) && (BOARD_SHOT_TITLE.test(node.title) || node.metadata?.workflowKind === "shot");
    const grouped = new Set<string>();
    const shotGroups: CanvasNodeData[][] = [];
    for (const source of next) {
        const ids = source.metadata?.storyboard?.rows?.flatMap((row) => [row.imageNodeId, row.videoNodeId]) ?? [];
        const shots = [...new Set(ids)].flatMap((id) => {
            const node = id ? byId.get(id) : undefined;
            return node && !node.parentId && isShot(node) && !grouped.has(node.id) ? [node] : [];
        });
        if (!shots.length) continue;
        shots.forEach((node) => grouped.add(node.id));
        shotGroups.push(shots);
    }
    // Older boards lack row bindings. Their adjacent tiles still form a single grid.
    const unbound = next.filter((node) => !node.parentId && BOARD_SHOT_TITLE.test(node.title) && isShot(node) && !grouped.has(node.id));
    const shotIndex = buildCanvasSpatialIndex(unbound.map((node) => ({ id: node.id, bounds: canvasNodeBounds(before.get(node.id) ?? node), value: node })));
    for (const shot of unbound) {
        if (grouped.has(shot.id)) continue;
        const group = [shot];
        grouped.add(shot.id);
        for (const member of group) {
            const { left, right, top, bottom } = canvasNodeBounds(before.get(member.id) ?? member);
            for (const neighbor of shotIndex.query({ left: left - 64, right: right + 64, top: top - 72, bottom: bottom + 72 })) {
                if (grouped.has(neighbor.id)) continue;
                grouped.add(neighbor.id);
                group.push(neighbor);
            }
        }
        shotGroups.push(group);
    }

    for (const shots of shotGroups) {
        if (shots.some((node) => resized.has(node.id) || !before.has(node.id))) {
            const entries = shots.map((node) => ({ original: before.get(node.id) ?? node, node }));
            separate(entries, "y", GENERATION_LAYOUT_GAP_Y);
            separate(entries, "x", GENERATION_LAYOUT_GAP_X);
            for (const { node } of entries) if (node !== byId.get(node.id)) changed.set(node.id, node);
        }
    }

    if (!resized.size && !frames.some((frame) => boardFrames.has(frame.id) && (childrenByFrame.get(frame.id) ?? []).some((child) => !before.has(child.id))) && !shotGroups.some((shots) => shots.some((shot) => !before.has(shot.id)))) return next;

    const movable: Array<{ nodes: CanvasNodeData[]; members: CanvasNodeData[] }> = [];
    const occupied: CanvasSpatialBounds[] = [];
    const addBlock = (nodes: CanvasNodeData[], members: CanvasNodeData[], canMove: boolean) => {
        if (canMove && members.every((node) => !node.metadata?.locked)) movable.push({ nodes, members });
        else occupied.push(enclosingBounds(nodes.map(placed)));
    };
    const rootNodes = next.filter((node) => !node.parentId && !grouped.has(node.id));
    for (const node of rootNodes) {
        const children = childrenByFrame.get(node.id) ?? [];
        addBlock([node], [node, ...children], boardFrames.has(node.id) || changed.has(node.id) || resized.has(node.id));
    }
    for (const shots of shotGroups) addBlock(shots, shots, true);
    for (const { nodes, members } of movable) {
        const bounds = enclosingBounds(nodes.map(placed));
        const { x, y } = nearbyPosition(bounds, occupied);
        if (x || y) {
            for (const member of members) {
                const node = placed(member);
                changed.set(node.id, move(node, node.position.x + x, node.position.y + y));
            }
        }
        occupied.push({ left: bounds.left + x, right: bounds.right + x, top: bounds.top + y, bottom: bounds.bottom + y });
    }
    return changed.size ? next.map((node) => changed.get(node.id) ?? node) : next;
}
