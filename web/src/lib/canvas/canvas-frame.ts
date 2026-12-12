import { CanvasNodeType, type CanvasConnection, type CanvasNodeData, type Position } from "@/types/canvas";
import { buildCanvasSpatialIndex, canvasNodeBounds, type CanvasSpatialBounds, type CanvasSpatialIndex } from "@/lib/canvas/canvas-spatial-index";

export const FRAME_HEADER_HEIGHT = 36;
export const FRAME_PADDING = 24;
export const FRAME_COLLAPSED_WIDTH = 240;
export const FRAME_COLLAPSED_HEIGHT = 144;
export const FOLDER_COLLAPSED_WIDTH = 360;
export const FOLDER_COLLAPSED_HEIGHT = 280;

export function isFrameNode(node?: CanvasNodeData | null): node is CanvasNodeData & { type: CanvasNodeType.Frame } {
    return node?.type === CanvasNodeType.Frame;
}

export function isCanvasFolderNode(node?: CanvasNodeData | null) {
    return isFrameNode(node) && Boolean(node.metadata?.folder);
}

export function canFrameContain(node: CanvasNodeData) {
    return node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Text || node.type === CanvasNodeType.Drawing || node.type === CanvasNodeType.Script || node.type === CanvasNodeType.Video;
}

export function canFolderContain(node: CanvasNodeData) {
    return node.type !== CanvasNodeType.Frame;
}

export function canLinkedFolderArchive(node: CanvasNodeData) {
    return (node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Video || node.type === CanvasNodeType.Audio || node.type === CanvasNodeType.Text) && Boolean(node.metadata?.assetId || node.metadata?.content?.trim());
}

export function getFrameChildren(frameId: string, nodes: CanvasNodeData[]) {
    return nodes.filter((node) => node.parentId === frameId);
}

export function getFrameChildIds(frameId: string, nodes: CanvasNodeData[]) {
    return new Set(getFrameChildren(frameId, nodes).map((node) => node.id));
}

type FrameGeometry = Pick<CanvasNodeData, "position" | "width" | "height">;

export function expandCanvasFrameBounds(frame: FrameGeometry, children: Iterable<CanvasSpatialBounds>): FrameGeometry {
    let { left, top, right, bottom } = canvasNodeBounds(frame);
    for (const bounds of children) {
        left = Math.min(left, bounds.left - FRAME_PADDING);
        top = Math.min(top, bounds.top - FRAME_HEADER_HEIGHT - FRAME_PADDING);
        right = Math.max(right, bounds.right + FRAME_PADDING);
        bottom = Math.max(bottom, bounds.bottom + FRAME_PADDING);
    }
    return { position: { x: left, y: top }, width: right - left, height: bottom - top };
}

export function resizeCanvasFrameToChildren(frame: CanvasNodeData, children: CanvasNodeData[]) {
    const state = frame.metadata?.frame;
    const width = state?.collapsed ? (state.expandedWidth ?? frame.width) : frame.width;
    const height = state?.collapsed ? (state.expandedHeight ?? frame.height) : frame.height;
    const bounds = expandCanvasFrameBounds({ position: frame.position, width, height }, children.map(canvasNodeBounds));
    if (bounds.position.x === frame.position.x && bounds.position.y === frame.position.y && bounds.width === width && bounds.height === height) return frame;
    return {
        ...frame,
        position: bounds.position,
        width: state?.collapsed ? frame.width : bounds.width,
        height: state?.collapsed ? frame.height : bounds.height,
        metadata: { ...frame.metadata, frame: { ...state, collapsed: Boolean(state?.collapsed), expandedWidth: bounds.width, expandedHeight: bounds.height } },
    };
}

export function getCollapsedParentFrame(node: CanvasNodeData, nodes: CanvasNodeData[]) {
    if (!node.parentId) return null;
    const frame = nodes.find((item) => item.id === node.parentId && isFrameNode(item));
    return frame?.metadata?.frame?.collapsed ? frame : null;
}

export function isNodeHiddenByCollapsedFrame(node: CanvasNodeData, nodes: CanvasNodeData[]) {
    return Boolean(getCollapsedParentFrame(node, nodes));
}

/** Build minimap input in one pass; parent lookup must stay O(1) on large canvases. */
export function visibleCanvasMinimapNodes(nodes: CanvasNodeData[]) {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const collapsedFrameIds = new Set(nodes.filter((node) => isFrameNode(node) && node.metadata?.frame?.collapsed).map((node) => node.id));
    return nodes.filter((node) => {
        const parent = node.parentId ? byId.get(node.parentId) : undefined;
        return !parent || !collapsedFrameIds.has(parent.id);
    });
}

export function findFrameDropTarget(nodes: CanvasNodeData[], draggedNodeIds: Set<string>) {
    const dragged = nodes.filter((node) => draggedNodeIds.has(node.id));
    if (!dragged.length) return null;

    return [...nodes].reverse().find((frame) => isValidFrameDropTarget(frame, dragged, draggedNodeIds))?.id || null;
}

export type CanvasFrameDropIndex = CanvasSpatialIndex<CanvasNodeData>;

export function buildCanvasFrameDropIndex(nodes: CanvasNodeData[]): CanvasFrameDropIndex {
    return buildCanvasSpatialIndex(nodes.filter(isFrameNode).map((node) => ({ id: node.id, bounds: canvasNodeBounds(node), value: node })));
}

/** Finds a drop target using the drag preview offset without rebuilding all node positions. */
export function findFrameDropTargetFromIndex(index: CanvasFrameDropIndex, draggedNodes: CanvasNodeData[], draggedNodeIds: Set<string>, offset: Position) {
    if (!draggedNodes.length) return null;
    const centers = draggedNodes.map((node) => ({ x: node.position.x + offset.x + node.width / 2, y: node.position.y + offset.y + node.height / 2 }));
    const left = Math.min(...centers.map((center) => center.x)) - 0.01;
    const top = Math.min(...centers.map((center) => center.y)) - 0.01;
    const right = Math.max(...centers.map((center) => center.x)) + 0.01;
    const bottom = Math.max(...centers.map((center) => center.y)) + 0.01;
    return [...index.query({ left, top, right, bottom })].reverse().find((frame) => isValidFrameDropTarget(frame, draggedNodes, draggedNodeIds, offset))?.id || null;
}

function isValidFrameDropTarget(frame: CanvasNodeData, dragged: CanvasNodeData[], draggedNodeIds: Set<string>, offset: Position = { x: 0, y: 0 }) {
    if (!isFrameNode(frame) || (frame.metadata?.frame?.collapsed && !isCanvasFolderNode(frame)) || draggedNodeIds.has(frame.id)) return false;
    const canContain = frame.metadata?.folder?.assetFolderId ? canLinkedFolderArchive : isCanvasFolderNode(frame) ? canFolderContain : canFrameContain;
    if (!dragged.every(canContain)) return false;
    const left = frame.position.x;
    const top = frame.position.y + (isCanvasFolderNode(frame) && frame.metadata?.frame?.collapsed ? 0 : FRAME_HEADER_HEIGHT);
    const right = frame.position.x + frame.width;
    const bottom = frame.position.y + frame.height;
    return dragged.every((node) => {
        const centerX = node.position.x + offset.x + node.width / 2;
        const centerY = node.position.y + offset.y + node.height / 2;
        return centerX >= left && centerX <= right && centerY >= top && centerY <= bottom;
    });
}

export function applyFrameDrop(nodes: CanvasNodeData[], draggedNodeIds: Set<string>, frameId: string | null, keepGroupMembership = false) {
    const target = frameId ? nodes.find((node) => node.id === frameId && isFrameNode(node)) : null;
    const canContain = target?.metadata?.folder?.assetFolderId ? canLinkedFolderArchive : target && isCanvasFolderNode(target) ? canFolderContain : canFrameContain;
    const affectedFrames = new Set<string>();
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const next = nodes.map((node) => {
        if (!draggedNodeIds.has(node.id)) return node;
        if (target && canContain(node)) {
            affectedFrames.add(target.id);
            return node.parentId === target.id ? node : { ...node, parentId: target.id };
        }
        if (!frameId && node.parentId) {
            const parent = byId.get(node.parentId);
            if (keepGroupMembership && isFrameNode(parent) && !isCanvasFolderNode(parent)) {
                affectedFrames.add(parent.id);
                return node;
            }
            return { ...node, parentId: undefined };
        }
        return node;
    });
    if (target && isCanvasFolderNode(target) && target.metadata?.frame?.collapsed && affectedFrames.has(target.id)) {
        return layoutCollapsedFolderChildren(next, target);
    }
    if (!affectedFrames.size) return next;
    const childrenByFrame = new Map<string, CanvasNodeData[]>();
    for (const node of next) {
        if (!node.parentId || !affectedFrames.has(node.parentId)) continue;
        const children = childrenByFrame.get(node.parentId);
        if (children) children.push(node);
        else childrenByFrame.set(node.parentId, [node]);
    }
    return next.map((node) => {
        const children = childrenByFrame.get(node.id);
        return children && !node.metadata?.locked ? resizeCanvasFrameToChildren(node, children) : node;
    });
}

function layoutCollapsedFolderChildren(nodes: CanvasNodeData[], folder: CanvasNodeData) {
    const children = getFrameChildren(folder.id, nodes);
    if (!children.length) return nodes;
    const gap = 24;
    const padding = FRAME_PADDING;
    const columns = Math.min(3, Math.ceil(Math.sqrt(children.length)));
    const rows = Math.ceil(children.length / columns);
    const cellWidth = Math.max(...children.map((node) => node.width));
    const cellHeight = Math.max(...children.map((node) => node.height));
    const expandedWidth = padding * 2 + columns * cellWidth + Math.max(columns - 1, 0) * gap;
    const expandedHeight = FRAME_HEADER_HEIGHT + padding * 2 + rows * cellHeight + Math.max(rows - 1, 0) * gap;
    const indexById = new Map(children.map((node, index) => [node.id, index]));

    return nodes.map((node) => {
        if (node.id === folder.id) {
            return {
                ...node,
                metadata: {
                    ...node.metadata,
                    frame: { collapsed: true, expandedWidth, expandedHeight },
                },
            };
        }
        const index = indexById.get(node.id);
        if (index === undefined) return node;
        const column = index % columns;
        const row = Math.floor(index / columns);
        return {
            ...node,
            position: {
                x: folder.position.x + padding + column * (cellWidth + gap) + (cellWidth - node.width) / 2,
                y: folder.position.y + FRAME_HEADER_HEIGHT + padding + row * (cellHeight + gap) + (cellHeight - node.height) / 2,
            },
        };
    });
}

export function resolveFrameConnection(connection: CanvasConnection, nodes: CanvasNodeData[]) {
    const from = nodes.find((node) => node.id === connection.fromNodeId);
    const to = nodes.find((node) => node.id === connection.toNodeId);
    if (!from || !to) return null;

    const displayFrom = getCollapsedParentFrame(from, nodes) || from;
    const displayTo = getCollapsedParentFrame(to, nodes) || to;
    if (displayFrom.id === displayTo.id) return null;
    return { from: displayFrom, to: displayTo };
}
