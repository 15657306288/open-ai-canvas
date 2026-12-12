import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import type { AiConfig } from "@/stores/use-config-store";
import { canDownloadCanvasNodeMedia } from "./canvas-media-download";
import { isCanvasNodeGenerating } from "./canvas-node-task-state";
import { generationSpecMetadata, nodeGenerationPrompt, readNodeGenerationSpec, specFromConfig } from "./generation-contract";

export function canvasSelectionGenerationMetadata(node: CanvasNodeData, config: AiConfig) {
    const current = readNodeGenerationSpec(node);
    if (!current || (current.mode !== "image" && current.mode !== "video")) return undefined;
    const spec = specFromConfig(current.mode, current.prompt, config, current.referenceBindings, current.textInputMode);
    return {
        ...generationSpecMetadata(spec),
        ...(current.mode === "video" ? { arkPrivateAssetUpload: config.videoArkPrivateAssetUpload } : {}),
    };
}

export function activeCanvasBatchTargets(nodes: CanvasNodeData[]) {
    return new Set(
        nodes
            .flatMap((node) => node.metadata?.generationBatches ?? [])
            .flatMap((batch) => batch.items.filter((item) => item.status === "waiting" || item.status === "submitting" || item.status === "queued" || item.status === "running").map((item) => item.nodeId)),
    );
}

export function canvasSelectionGenerationTargets(nodes: CanvasNodeData[], selected: ReadonlySet<string>) {
    const active = activeCanvasBatchTargets(nodes);
    const candidates = nodes.filter(
        (node) =>
            selected.has(node.id) &&
            (node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Video) &&
            !node.metadata?.locked &&
            !node.metadata?.taskId &&
            node.metadata?.status !== "error" &&
            !canDownloadCanvasNodeMedia(node) &&
            !isCanvasNodeGenerating(node) &&
            !active.has(node.id) &&
            Boolean(nodeGenerationPrompt(node).trim()),
    );
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const candidate of candidates) {
        if (candidate.type === CanvasNodeType.Image) active.add(candidate.id);
    }
    return candidates.filter((node) => node.type !== CanvasNodeType.Video || canvasSelectionVideoReadiness(node, byId, active) !== "missing");
}

export function canvasSelectionVideoReadiness(node: CanvasNodeData, byId: ReadonlyMap<string, CanvasNodeData>, active: ReadonlySet<string>) {
    let waiting = false;
    for (const id of [node.metadata?.videoStartFrameNodeId, node.metadata?.videoEndFrameNodeId]) {
        if (!id) continue;
        const reference = byId.get(id);
        if (reference?.type === CanvasNodeType.Image && canDownloadCanvasNodeMedia(reference) && !isCanvasNodeGenerating(reference)) continue;
        if (reference?.type !== CanvasNodeType.Image || (!active.has(id) && !isCanvasNodeGenerating(reference))) return "missing";
        waiting = true;
    }
    return waiting ? "waiting" : "ready";
}
