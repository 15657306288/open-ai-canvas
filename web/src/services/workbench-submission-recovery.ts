import localforage from "localforage";
import { localForageStorageForScope } from "@/lib/localforage-storage";
import { getActiveUserScope } from "@/lib/user-scope";
import type { WorkbenchReference } from "@/pages/workbench/workbench-composer";
import type { WorkbenchKind } from "@/services/api/workbench";
import type { GenerationTask } from "@/services/api/task-center";
import type { AiConfig } from "@/stores/use-config-store";

export type BatchRequest = {
    kind: WorkbenchKind;
    route: "workbench" | "tasks";
    prompt: string;
    model: string;
    logicalModelId?: string;
    channelId?: string;
    toolId?: string;
    presetId?: string;
    parameters: Record<string, unknown>;
    references: WorkbenchReference[];
    generationConfig: Partial<AiConfig>;
    videoOperation?: string;
};
export type LocalBatch = {
    id: string;
    createdAt: string;
    prompt: string;
    toolName?: string;
    modelLabel: string;
    parameters: Record<string, unknown>;
    ratio?: number;
    plan: number[];
    states: Array<"pending" | "submitting" | "created" | "failed">;
    receipts: Record<number, GenerationTask>;
    submitting: boolean;
    error?: string;
    request: BatchRequest;
};
const PREFIX = "workbench-submission:";
const writes = new Map<string, Promise<unknown>>();

// Freeze generation choices, never a channel, credential, URL or media blob.
export function workbenchGenerationOptions(config: Partial<AiConfig>): Partial<AiConfig> {
    const { model, imageModel, videoModel, size, quality, imageResolution, count, videoSeconds, vquality, videoGenerateAudio, videoWatermark, transparentBackground, imageParameters } = config;
    return { model, imageModel, videoModel, size, quality, imageResolution, count, videoSeconds, vquality, videoGenerateAudio, videoWatermark, transparentBackground, imageParameters };
}

function write(scope: string, id: string, operation: () => Promise<unknown> | unknown) {
    const key = `${scope}:${id}`;
    const pending = (writes.get(key) || Promise.resolve()).catch(() => undefined).then(operation);
    writes.set(key, pending);
    void pending.catch(() => undefined);
    return pending;
}

export function saveWorkbenchBatch(scope: string, batch: LocalBatch) {
    const snapshot = JSON.stringify({ ...batch, request: { ...batch.request, generationConfig: workbenchGenerationOptions(batch.request.generationConfig), references: batch.request.references.map((ref) => ({ ...ref, previewUrl: "" })) } });
    return write(scope, batch.id, () => localForageStorageForScope(scope).setItem(PREFIX + batch.id, snapshot));
}

export function removeWorkbenchBatch(scope: string, id: string) {
    return write(scope, id, () => localForageStorageForScope(scope).removeItem(PREFIX + id));
}

export async function loadWorkbenchBatches(scope: string, kind: WorkbenchKind): Promise<LocalBatch[]> {
    const suffix = `:user:${scope}`;
    const result: LocalBatch[] = [];
    for (const key of (await localforage.keys()).filter((key) => key.startsWith(PREFIX) && key.endsWith(suffix))) {
        if (getActiveUserScope() !== scope) return [];
        const raw = await localForageStorageForScope(scope).getItem(key.slice(0, -suffix.length));
        if (!raw) continue;
        const batch = JSON.parse(String(raw)) as LocalBatch;
        if (batch.request.kind !== kind) continue;
        // A disconnected browser does not prove failure or authorize a new
        // charge. Continue with the original per-slot identity on explicit retry.
        result.push({ ...batch, submitting: false, states: batch.states.map((state, index) => (batch.receipts[index] ? "created" : state === "created" ? state : "failed")) });
    }
    return result;
}
