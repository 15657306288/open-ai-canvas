import { localForageStorageForScope } from "@/lib/localforage-storage";
import { creationMessageMayHaveExternalVideoResult } from "@/lib/creation-message-recovery";
import { getActiveUserScope } from "@/lib/user-scope";

export const CREATION_CONVERSATIONS_KEY = "creation-conversations-v1";

type PendingCreationMessage = {
    id: string;
    role: "user" | "assistant";
    mode?: string;
    status?: string;
    createdAt?: string;
    taskIds?: string[];
    errorKind?: string;
    syncInterrupted?: boolean;
    settings?: { count?: string };
    error?: string;
};

export type StoredCreationConversation = {
    id: string;
    messages: PendingCreationMessage[];
};

export type UnlinkedCreationMessageTarget = {
    conversationId: string;
    messageId: string;
    status: string;
    createdAt?: string;
    expectedTaskCount: number;
    existingTaskIds: string[];
};

export function updateCreationConversationSnapshot<T extends { id: string }>(conversations: T[], conversationId: string, updater: (conversation: T) => T) {
    return conversations.map((conversation) => (conversation.id === conversationId ? updater(conversation) : conversation));
}

// 对话、生成任务与素材是独立持久状态；删除历史记录不能在这里级联清理任务或资源。
export function removeCreationConversationSnapshot<T extends { id: string }>(conversations: T[], conversationId: string) {
    if (!conversationId) throw new Error("缺少要删除的创作对话 ID");
    const next = conversations.filter((conversation) => conversation.id !== conversationId);
    if (next.length === conversations.length) throw new Error("要删除的创作对话不存在");
    return next;
}

/**
 * 媒体消息的前端等待可能先于后端结束（轮询中断、长视频），消息曾被判失败但任务其实已经成功。
 * 失败态一并纳入恢复：任务成功就把结果补回消息；后端已确认失败（errorKind=task）的不再反复订阅。
 */
function isRecoverableCreationStatus(message: PendingCreationMessage) {
    if (message.role !== "assistant") return false;
    if (message.mode === "text") return message.status === "streaming" || message.status === "pending";
    return message.status === "pending" || (message.status === "error" && (message.errorKind !== "task" || creationMessageMayHaveExternalVideoResult(message)));
}

function isRecoverableCreationMessage(message: PendingCreationMessage) {
    return isRecoverableCreationStatus(message) && Boolean(message.taskIds?.length);
}

export function expectedCreationMessageTaskCount(message: Pick<PendingCreationMessage, "mode" | "settings">) {
    if (message.mode !== "image") return 1;
    const count = Math.floor(Number(message.settings?.count));
    return Number.isFinite(count) && count > 1 ? Math.min(15, count) : 1;
}

/**
 * 提交 /api/tasks 时若页面切换、刷新或网关超时（499/504），后端可能已建出任务并完成生成，
 * 但前端消息还未写入 taskIds（或批量生成只回写了部分 taskIds）。这类消息需要按 (conversationId, messageId) 反查任务。
 */
export function unlinkedCreationMessages(conversations: StoredCreationConversation[]): UnlinkedCreationMessageTarget[] {
    const targets: UnlinkedCreationMessageTarget[] = [];
    for (const conversation of conversations) {
        for (const message of conversation.messages) {
            if (!isRecoverableCreationStatus(message) || !message.status) continue;
            const existingTaskIds = Array.from(new Set((message.taskIds || []).filter(Boolean)));
            const expectedTaskCount = expectedCreationMessageTaskCount(message);
            if (existingTaskIds.length >= expectedTaskCount) continue;
            targets.push({
                conversationId: conversation.id,
                messageId: message.id,
                status: message.status,
                createdAt: message.createdAt,
                expectedTaskCount,
                existingTaskIds,
            });
        }
    }
    return targets;
}

export function pendingCreationTaskKey(conversations: StoredCreationConversation[]) {
    return conversations.flatMap((conversation) => conversation.messages.flatMap((message) => (isRecoverableCreationMessage(message) ? [`${conversation.id}:${message.id}:${(message.taskIds || []).join(",")}`] : []))).join("|");
}

export function pendingCreationTaskIds(conversations: StoredCreationConversation[]) {
    const taskIds = conversations.flatMap((conversation) =>
        conversation.messages.flatMap((message) => {
            if (!isRecoverableCreationMessage(message)) return [];
            return message.taskIds || [];
        }),
    );
    return Array.from(new Set(taskIds));
}

export async function loadCreationConversations<T extends StoredCreationConversation>(scope = getActiveUserScope()) {
    const storage = localForageStorageForScope(scope);
    const synced = await storage.getItem("creation-history-sync-v1");
    if (synced) {
        const envelope = JSON.parse(synced);
        if (envelope.version !== 1 || !Array.isArray(envelope.conversations)) throw new Error("创作对话同步缓存无效");
        return envelope.conversations as T[];
    }
    const value = await storage.getItem(CREATION_CONVERSATIONS_KEY);
    if (!value) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        throw new Error("创作对话持久状态无效");
    }
    if (!Array.isArray(parsed)) throw new Error("创作对话持久状态无效");
    return parsed as T[];
}

export function persistableCreationConversations<T extends StoredCreationConversation>(conversations: T[]) {
    return conversations.map((conversation) => ({
        ...conversation,
        messages: conversation.messages.map((message) => {
            const candidate = message as PendingCreationMessage & { resultUrls?: unknown; resultStorageKeys?: unknown };
            if (!Array.isArray(candidate.resultStorageKeys) || candidate.resultStorageKeys.length === 0) return message;
            const { resultUrls: _transientResultUrls, ...persistedMessage } = candidate;
            return persistedMessage as typeof message;
        }),
    })) as T[];
}

export async function saveCreationConversations<T extends StoredCreationConversation>(conversations: T[]) {
    const storage = localForageStorageForScope(getActiveUserScope());
    await storage.setItem(CREATION_CONVERSATIONS_KEY, JSON.stringify(persistableCreationConversations(conversations)));
}
