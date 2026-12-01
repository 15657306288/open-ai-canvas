import { translate } from "@/i18n";
import { createClientId } from "@/lib/client-id";
import { generationErrorMessage } from "@/lib/generation-error";
import { creationMessageMayHaveExternalVideoResult } from "@/lib/creation-message-recovery";
import type { BackendGenerationResult } from "@/services/api/generation-task";
import type { GenerationTask } from "@/services/api/task-center";
import { creationAttachmentKind, type CreationAttachment } from "./creation-assets";
import type { CreationConversation, CreationMessage, CreationShotRailEntry } from "./creation-types";

type CreationRuntime = typeof import("./creation-runtime");
export type PersistedCreationTask = GenerationTask & { creationResultUrls?: string[]; creationResultStorageKeys?: string[]; creationError?: string };

export function newConversation(): CreationConversation {
    return { id: createClientId(), title: translate("create.conversation.untitled"), updatedAt: new Date().toISOString(), messages: [] };
}

export function newMessage(role: CreationMessage["role"], content: string, extra: Partial<CreationMessage> = {}): CreationMessage {
    return { id: createClientId(), role, content, createdAt: new Date().toISOString(), ...extra };
}

export function creationShotRail(messages: CreationMessage[]): CreationShotRailEntry[] {
    const rail: CreationShotRailEntry[] = [];
    let ordinal = 0;
    let lastIndex = -1;
    for (const message of messages) {
        const isVideo = (message.mode || "text") === "video";
        if (message.role === "user") {
            if (!isVideo) continue;
            ordinal += 1;
            rail.push({ key: message.id, ordinal, user: message });
            lastIndex = rail.length - 1;
        } else if (isVideo && lastIndex >= 0 && !rail[lastIndex].result) {
            rail[lastIndex].result = message;
        }
    }
    return rail;
}

export function creationVideoShotOrdinal(shots: CreationShotRailEntry[], item: CreationMessage): number {
    const own = shots.find((entry) => (item.role === "user" ? entry.user.id === item.id : entry.result?.id === item.id));
    return own?.ordinal || 0;
}

export function completedCreationGenerationTask(
    runtime: CreationRuntime,
    input: { taskId: string; task?: GenerationTask; mode: "image" | "video"; prompt: string; result: BackendGenerationResult; conversationId: string; messageId: string; batchIndex?: number; batchCount?: number },
): GenerationTask {
    const now = new Date().toISOString();
    const task = input.task ?? { id: input.taskId, type: input.mode, status: "succeeded" as const, prompt: input.prompt, attempts: 1, createdAt: now, updatedAt: now };
    return runtime.projectGenerationTaskResult(
        {
            ...task,
            status: "succeeded",
            prompt: input.prompt,
            clientContext: {
                conversationId: input.conversationId,
                messageId: input.messageId,
                ...(typeof input.batchIndex === "number" ? { batchIndex: input.batchIndex } : {}),
                ...(typeof input.batchCount === "number" ? { batchCount: input.batchCount } : {}),
            },
        },
        input.result,
    );
}

export function isVideoAttachment(attachment: CreationAttachment): attachment is CreationAttachment & { url: string } {
    return creationAttachmentKind(attachment) === "video";
}

export function isImageAttachment(attachment: CreationAttachment): attachment is CreationAttachment & { dataUrl: string; width?: number; height?: number } {
    return creationAttachmentKind(attachment) === "image";
}

function creationTaskClientContext(task: Pick<GenerationTask, "clientContext" | "inputJson">): NonNullable<GenerationTask["clientContext"]> | undefined {
    if (task.clientContext?.conversationId && task.clientContext.messageId) return task.clientContext;
    if (!task.inputJson) return task.clientContext;
    try {
        const parsed = JSON.parse(task.inputJson) as { metadata?: Record<string, unknown> };
        const metadata = parsed?.metadata;
        if (!metadata || metadata.source !== "create-page") return task.clientContext;
        const conversationId = typeof metadata.conversationId === "string" ? metadata.conversationId : "";
        const messageId = typeof metadata.messageId === "string" ? metadata.messageId : "";
        if (!conversationId || !messageId) return task.clientContext;
        const batchIndex = typeof metadata.batchIndex === "number" && Number.isFinite(metadata.batchIndex) ? metadata.batchIndex : undefined;
        const batchCount = typeof metadata.batchCount === "number" && Number.isFinite(metadata.batchCount) ? metadata.batchCount : undefined;
        return {
            ...task.clientContext,
            conversationId,
            messageId,
            ...(batchIndex !== undefined ? { batchIndex } : {}),
            ...(batchCount !== undefined ? { batchCount } : {}),
        };
    } catch {
        return task.clientContext;
    }
}
export function attachCreationTaskContexts(tasks: GenerationTask[], conversations: CreationConversation[]) {
    const byTaskId = new Map<string, { prompt: string; clientContext: NonNullable<GenerationTask["clientContext"]> }>();
    const byMessageKey = new Map<string, { prompt: string; taskCount: number }>();
    for (const conversation of conversations) {
        for (const [messageIndex, message] of conversation.messages.entries()) {
            if (message.role !== "assistant") continue;
            const prompt = conversation.messages[messageIndex - 1]?.role === "user" ? conversation.messages[messageIndex - 1].content : "";
            byMessageKey.set(`${conversation.id}\0${message.id}`, { prompt, taskCount: message.taskIds?.length || 0 });
            if (!message.taskIds?.length) continue;
            for (const [batchIndex, taskId] of message.taskIds.entries()) byTaskId.set(taskId, { prompt, clientContext: { conversationId: conversation.id, messageId: message.id, batchIndex, batchCount: message.taskIds.length } });
        }
    }
    return tasks.map((task) => {
        const parsed = creationTaskClientContext(task);
        const mapped = byTaskId.get(task.id);
        if (mapped) {
            const batchCount = Math.max(mapped.clientContext.batchCount || 0, parsed?.batchCount || 0);
            const batchIndex = typeof parsed?.batchIndex === "number" ? parsed.batchIndex : mapped.clientContext.batchIndex;
            return {
                ...task,
                prompt: mapped.prompt || task.prompt,
                clientContext: {
                    ...parsed,
                    ...mapped.clientContext,
                    ...(typeof batchIndex === "number" ? { batchIndex } : {}),
                    ...(batchCount > 0 ? { batchCount } : {}),
                },
            };
        }
        if (parsed?.conversationId && parsed.messageId) {
            const owner = byMessageKey.get(`${parsed.conversationId}\0${parsed.messageId}`);
            if (owner) {
                const batchCount = Math.max(owner.taskCount, parsed.batchCount || 0);
                return {
                    ...task,
                    prompt: owner.prompt || task.prompt,
                    clientContext: {
                        ...parsed,
                        ...(batchCount > 0 ? { batchCount } : {}),
                    },
                };
            }
            return { ...task, clientContext: parsed };
        }
        return task;
    });
}

function creationMessageCanBindDiscoveredTask(message: CreationMessage) {
    if (message.role !== "assistant") return false;
    if (message.mode === "text") return message.status === "pending" || message.status === "streaming";
    return message.status === "pending" || (message.status === "error" && message.errorKind !== "task");
}

/**
 * 将后端按 (conversationId, messageId) 反查到的任务重新绑定到创作消息：
 * 解决 /api/tasks 请求因切页、刷新或网关超时未能回写 taskIds，导致卡片永久卡在“正在提交”的问题。
 */
export function bindDiscoveredCreationTasks(conversations: CreationConversation[], tasks: GenerationTask[]): { conversations: CreationConversation[]; discoveredTaskIds: string[] } {
    const grouped = new Map<string, GenerationTask[]>();
    for (const task of tasks) {
        const context = creationTaskClientContext(task);
        if (!context?.conversationId || !context.messageId) continue;
        const key = `${context.conversationId}\0${context.messageId}`;
        const list = grouped.get(key) || [];
        list.push({ ...task, clientContext: context });
        grouped.set(key, list);
    }
    if (!grouped.size) return { conversations, discoveredTaskIds: [] };

    let changed = false;
    const discoveredTaskIds: string[] = [];
    const next = conversations.map((conversation) => {
        let conversationChanged = false;
        const messages = conversation.messages.map((message) => {
            if (!creationMessageCanBindDiscoveredTask(message)) return message;
            const matched = grouped.get(`${conversation.id}\0${message.id}`);
            if (!matched?.length) return message;
            const ordered = [...matched].sort((left, right) => {
                const leftIndex = left.clientContext?.batchIndex ?? Number.MAX_SAFE_INTEGER;
                const rightIndex = right.clientContext?.batchIndex ?? Number.MAX_SAFE_INTEGER;
                if (leftIndex !== rightIndex) return leftIndex - rightIndex;
                const timeDiff = conversationTimestamp(left.createdAt) - conversationTimestamp(right.createdAt);
                return timeDiff !== 0 ? timeDiff : left.id.localeCompare(right.id);
            });
            const existing = message.taskIds || [];
            const existingSet = new Set(existing);
            const added = ordered.map((task) => task.id).filter((id) => !existingSet.has(id));
            if (!added.length) return message;
            const mergedTaskIds = Array.from(new Set([...ordered.map((task) => task.id), ...existing]));
            discoveredTaskIds.push(...added);
            conversationChanged = true;
            changed = true;
            const active = ordered.find((task) => task.status === "queued" || task.status === "running");
            if (active && message.status === "pending") {
                return creationMessageWithObservedTask(message, active, mergedTaskIds);
            }
            return {
                ...message,
                taskIds: mergedTaskIds,
                syncInterrupted: undefined,
            };
        });
        return conversationChanged ? { ...conversation, messages } : conversation;
    });
    return { conversations: changed ? next : conversations, discoveredTaskIds: Array.from(new Set(discoveredTaskIds)) };
}

/** 超过阈值仍未在后端查到对应任务的 pending 消息，标记为连接中断以露出“立即刷新 / 重新生成”入口。 */
export function markUnlinkedCreationMessagesInterrupted(conversations: CreationConversation[], messageIds: ReadonlySet<string>): CreationConversation[] {
    if (!messageIds.size) return conversations;
    let changed = false;
    const next = conversations.map((conversation) => {
        let conversationChanged = false;
        const messages = conversation.messages.map((message) => {
            if (message.role !== "assistant" || !messageIds.has(message.id)) return message;
            if ((message.status !== "pending" && message.status !== "streaming") || message.taskIds?.length || message.syncInterrupted) return message;
            conversationChanged = true;
            changed = true;
            return { ...message, syncInterrupted: true };
        });
        return conversationChanged ? { ...conversation, messages } : conversation;
    });
    return changed ? next : conversations;
}

export async function materializeCreationTaskResults(runtime: CreationRuntime, tasks: GenerationTask[], signal?: AbortSignal): Promise<PersistedCreationTask[]> {
    return Promise.all(
        tasks.map(async (task): Promise<PersistedCreationTask> => {
            // 文本正文保存在 resultJson，不进入媒体资源化链路。
            if (task.status !== "succeeded" || !task.clientContext || task.type === "canvas_text") return task;
            try {
                const materialized = await runtime.runGenerationConsumer(signal, (managedSignal: AbortSignal) => runtime.materializeGenerationTaskAssets(task, managedSignal));
                const creationResultUrls = runtime.generationTaskMaterializedUrls(materialized);
                const creationResultStorageKeys = runtime.generationTaskMaterializedStorageKeys(materialized);
                return creationResultUrls.length || creationResultStorageKeys.length
                    ? { ...materialized, ...(creationResultUrls.length ? { creationResultUrls } : {}), ...(creationResultStorageKeys.length ? { creationResultStorageKeys } : {}) }
                    : materialized;
            } catch (error) {
                return { ...task, creationError: error instanceof Error ? error.message : translate("create.conversation.materializeFailed") };
            }
        }),
    );
}

/** 失败但后端没有确认任务失败（含旧版本未分类的失败）：作品可能已生成，应提供“重新获取结果”。 */
export function creationMessageNeedsResultSync(message: Pick<CreationMessage, "status" | "errorKind" | "taskIds"> & Partial<Pick<CreationMessage, "mode" | "error">>) {
    return message.status === "error" && Boolean(message.taskIds?.length) && (message.errorKind !== "task" || creationMessageMayHaveExternalVideoResult(message));
}

// 仍需用任务终态来收敛的媒体消息：生成中，或失败但后端没有确认失败。
function creationMediaMessageAwaitsTask(message: CreationMessage, revive: boolean) {
    if (message.role !== "assistant") return false;
    return revive || message.status === "pending" || creationMessageNeedsResultSync(message);
}

const clearedCreationSyncState = { syncInterrupted: undefined, errorKind: undefined, mediaRecoverable: undefined } satisfies Partial<CreationMessage>;

/** 任务仍在进行：消息回到生成中，并刷新阶段与真实进度；没有变化时返回原对象，避免无谓重渲染与持久化。 */
function creationMessageWithObservedTask(message: CreationMessage, task: GenerationTask, nextTaskIds?: string[]): CreationMessage {
    const progress = typeof task.progress === "number" && Number.isFinite(task.progress) ? Math.round(task.progress) : undefined;
    const existingTaskIds = message.taskIds || [];
    const mergedTaskIds = nextTaskIds?.length ? Array.from(new Set([...nextTaskIds, ...existingTaskIds])) : existingTaskIds;
    const taskIdsUnchanged = mergedTaskIds.length === existingTaskIds.length && mergedTaskIds.every((id, index) => id === existingTaskIds[index]);
    const unchanged =
        message.status === "pending" &&
        !message.syncInterrupted &&
        !message.error &&
        !message.errorKind &&
        taskIdsUnchanged &&
        message.generationStatus === task.status &&
        message.generationStage === task.stage &&
        message.generationMediaStage === task.mediaStage &&
        message.generationProgress === progress;
    if (unchanged) return message;
    return {
        ...message,
        ...clearedCreationSyncState,
        status: "pending",
        content: message.status === "pending" ? message.content : "",
        error: undefined,
        ...(mergedTaskIds.length ? { taskIds: mergedTaskIds } : {}),
        generationStatus: task.status,
        generationStage: task.stage,
        generationMediaStage: task.mediaStage,
        generationProgress: progress,
    };
}

export function reconcileCreationTaskMessages(runtime: CreationRuntime, conversations: CreationConversation[], tasks: PersistedCreationTask[], options: { reviveMessageIds?: ReadonlySet<string> } = {}) {
    let changed = false;
    const next = conversations.map((conversation) => {
        let conversationChanged = false;
        let completedAt = conversation.updatedAt;
        const messages = conversation.messages.map((message) => {
            const taskIds = new Set(message.taskIds || []);
            const matches = tasks
                .filter((task) => taskIds.has(task.id) || (task.clientContext?.conversationId === conversation.id && task.clientContext.messageId === message.id))
                .sort((left, right) => (left.clientContext?.batchIndex || 0) - (right.clientContext?.batchIndex || 0));
            const active = matches.filter((task) => task.status === "queued" || task.status === "running");
            const nextTaskIds = Array.from(new Set([...(message.taskIds || []), ...matches.map((task) => task.id)]));
            if (message.role === "assistant" && message.mode === "text") {
                const recovery = runtime.recoverCreationTextTask(message, matches);
                if (!recovery) {
                    // 恢复监听已重新拿到任务状态，连接中断提示可以收起；正文仍等任务终态一次性回填。
                    if (!message.syncInterrupted || !active.length) return message;
                    conversationChanged = true;
                    changed = true;
                    return { ...message, ...(nextTaskIds.length ? { taskIds: nextTaskIds } : {}), syncInterrupted: undefined };
                }
                completedAt = matches.reduce((latest, task) => (conversationTimestamp(task.updatedAt) > conversationTimestamp(latest) ? task.updatedAt : latest), completedAt);
                conversationChanged = true;
                changed = true;
                return { ...message, ...recovery, ...(nextTaskIds.length ? { taskIds: nextTaskIds } : {}), syncInterrupted: undefined };
            }
            if (!creationMediaMessageAwaitsTask(message, Boolean(options.reviveMessageIds?.has(message.id)))) return message;
            const expectedTaskCount = Math.max(0, ...matches.map((task) => task.clientContext?.batchCount || 0));
            if (!matches.length || (expectedTaskCount > 0 && matches.length < expectedTaskCount)) return message;
            if (active.length) {
                const observed = creationMessageWithObservedTask(message, active[0], nextTaskIds);
                if (observed === message) return message;
                conversationChanged = true;
                changed = true;
                return observed;
            }

            const succeeded = matches.filter((task) => task.status === "succeeded");
            const resultUrls = Array.from(new Set(succeeded.flatMap(creationTaskResultUrls)));
            const resultStorageKeys = Array.from(new Set(succeeded.flatMap(creationTaskResultStorageKeys)));
            const failedCount = matches.filter((task) => task.status !== "succeeded" || Boolean(task.creationError)).length;
            completedAt = matches.reduce((latest, task) => (conversationTimestamp(task.updatedAt) > conversationTimestamp(latest) ? task.updatedAt : latest), completedAt);
            conversationChanged = true;
            changed = true;

            if (resultUrls.length || resultStorageKeys.length) {
                const content =
                    message.mode === "video"
                        ? translate("create.status.videoGenerated")
                        : failedCount
                          ? translate("create.status.imagesPartiallyGenerated", { done: resultStorageKeys.length || resultUrls.length, failed: failedCount })
                          : translate("create.status.imageGenerated");
                return {
                    ...message,
                    ...clearedCreationSyncState,
                    status: "done" as const,
                    content,
                    ...(resultUrls.length ? { resultUrls } : {}),
                    ...(resultStorageKeys.length ? { resultStorageKeys } : {}),
                    error: undefined,
                    generationStatus: "succeeded" as const,
                    taskIds: nextTaskIds,
                };
            }
            if (matches.every((task) => task.status === "cancelled")) {
                return { ...message, ...clearedCreationSyncState, status: "cancelled" as const, content: translate("create.status.stopped"), error: undefined, generationStatus: "cancelled" as const, taskIds: nextTaskIds };
            }
            // 任务成功但结果没能载入（资源化失败）不是生成失败：保留“重新获取结果”，不引导重新付费生成。
            const unavailable = succeeded.find((task) => task.creationError) || succeeded[0];
            const failed = matches.find((task) => task.status === "failed");
            if (unavailable) {
                return {
                    ...message,
                    ...clearedCreationSyncState,
                    status: "error" as const,
                    content: translate("create.status.failed"),
                    errorKind: "sync" as const,
                    error: generationErrorMessage(unavailable.creationError || translate("create.conversation.resultUnreadable")),
                    generationStatus: "succeeded" as const,
                    taskIds: nextTaskIds,
                };
            }
            return {
                ...message,
                ...clearedCreationSyncState,
                status: "error" as const,
                content: translate("create.status.failed"),
                errorKind: "task" as const,
                mediaRecoverable: matches.some((task) => task.status === "failed" && task.canRecoverMedia) || undefined,
                error: generationErrorMessage(failed?.error || translate("create.conversation.noResult")),
                generationStatus: failed ? ("failed" as const) : message.generationStatus,
                generationMediaStage: failed?.mediaStage,
                taskIds: nextTaskIds,
            };
        });
        return conversationChanged ? { ...conversation, messages, updatedAt: completedAt } : conversation;
    });
    return changed ? next : conversations;
}

function creationTaskResultUrls(task: PersistedCreationTask) {
    if (task.creationResultUrls?.length) return task.creationResultUrls;
    return [];
}

function creationTaskResultStorageKeys(task: PersistedCreationTask) {
    if (task.creationResultStorageKeys?.length) return task.creationResultStorageKeys;
    return [];
}

export function conversationTimestamp(value: string) {
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
}
