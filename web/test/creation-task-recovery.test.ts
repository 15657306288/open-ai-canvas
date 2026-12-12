import { describe, expect, test } from "bun:test";

import { attachCreationTaskContexts, creationMessageNeedsResultSync, reconcileCreationTaskMessages, type PersistedCreationTask } from "@/components/creation-shared/creation-conversations";
import type { CreationConversation, CreationMessage } from "@/components/creation-shared/creation-types";
import { pendingCreationTaskIds } from "@/services/creation-conversation-store";
import { recoverCreationTextTask } from "@/services/creation-text-task-recovery";
import { recoverMissingVideoResult } from "@/components/creation-shared/creation-runtime";
import { apiClient } from "@/services/api/request";

const runtime = { recoverCreationTextTask } as unknown as Parameters<typeof reconcileCreationTaskMessages>[0];
const at = "2026-10-27T11:00:00.000Z";

describe("interrupted image batches finish from observed tasks", () => {
    const source = () => conversations(assistant({ mode: "image", status: "pending", taskIds: ["task-a", "task-b"], settings: { ratio: "4:3", seconds: "", quality: "", videoQuality: "", count: "4" } }));
    const snapshots = () => [0, 1].map((index) => task({ id: index ? "task-b" : "task-a", type: "canvas_image", status: "succeeded", creationResultStorageKeys: [`resource:${index}`], clientContext: { batchCount: 4, batchIndex: index } }));
    const recovered = { settleInterruptedBatches: true };

    test("two successful tasks out of four requested stop phantom submitting slots", () => {
        const next = reconcileCreationTaskMessages(runtime, source(), snapshots(), recovered);
        expect(messageOf(next)).toMatchObject({ status: "done", generationStatus: "succeeded", content: "2 张图片已生成，2 张未完成", resultStorageKeys: ["resource:0", "resource:1"] });
        expect(messageOf(next).generationImages).toBeUndefined();
        expect(pendingCreationTaskIds(next)).toEqual([]);
        expect(reconcileCreationTaskMessages(runtime, next, snapshots(), recovered)).toBe(next);
    });

    test("wait for every linked task even without a requested count or batch metadata", () => {
        const original = source();
        delete original[0].messages[1].settings;
        const first = { ...snapshots()[0], clientContext: undefined };
        expect(messageOf(reconcileCreationTaskMessages(runtime, original, [first], recovered)).status).toBe("pending");
    });

    test("never finish a running or reconciling task or an in-page submission early", () => {
        for (const status of ["running", "queued", "reconciling"] as const) {
            const tasks = snapshots();
            tasks[1].status = status;
            expect(messageOf(reconcileCreationTaskMessages(runtime, source(), tasks, recovered)).status).toBe("pending");
        }
        expect(messageOf(reconcileCreationTaskMessages(runtime, source(), snapshots())).status).toBe("pending");
    });

    test("successful task with unreadable results offers recovery instead of eternal generation", () => {
        const tasks = snapshots().map((item) => ({ ...item, creationResultStorageKeys: undefined, creationError: "Failed to fetch" }));
        expect(messageOf(reconcileCreationTaskMessages(runtime, source(), tasks, recovered))).toMatchObject({ status: "error", errorKind: "sync", generationStatus: "succeeded" });
    });

    test("failed and cancelled tasks remain terminal when some slots were never submitted", () => {
        for (const status of ["failed", "cancelled"] as const) {
            const tasks = snapshots().map((item) => ({ ...item, status, creationResultStorageKeys: undefined }));
            expect(messageOf(reconcileCreationTaskMessages(runtime, source(), tasks, recovered)).status).toBe(status === "failed" ? "error" : "cancelled");
        }
    });

    test("server slot order survives response order and omitted zero batchIndex", () => {
        const original = source();
        original[0].messages[1].taskIds = ["task-b", "task-a"];
        const tasks = snapshots();
        delete tasks[0].clientContext!.batchIndex;
        const contextual = attachCreationTaskContexts(tasks, original);
        expect(contextual.map((item) => item.clientContext?.batchIndex)).toEqual([0, 1]);
        expect(contextual.map((item) => item.clientContext?.batchCount)).toEqual([4, 4]);
    });
});

test("reopening a four-image batch retains ordered completed pixels while others generate", () => {
    const original = conversations(assistant({ mode: "image", status: "pending", resultStorageKeys: ["resource:ready"], settings: { ratio: "4:3", seconds: "", quality: "", videoQuality: "", count: "4" }, taskIds: ["task-1", "task-2"] }));
    const tasks = [
        task({
            id: "task-1",
            type: "canvas_image",
            status: "succeeded",
            resultJson: JSON.stringify({ images: [{ dataUrl: "/api/resources/ready/file", storageKey: "resource:ready" }] }),
            clientContext: { source: "create-page", batchIndex: 0, batchCount: 4 },
        }),
        task({ id: "task-2", type: "canvas_image", status: "running", clientContext: { source: "create-page", batchIndex: 1, batchCount: 4 } }),
    ];
    const restored = reconcileCreationTaskMessages(runtime, original, tasks);
    const message = restored[0].messages[1];
    expect(message.status).toBe("pending");
    expect(message.generationImages).toHaveLength(4);
    expect(message.generationImages?.[0]?.previewUrl).toBe("/api/resources/ready/file");
    expect(message.generationImages?.[1]?.status).toBe("running");
    expect(reconcileCreationTaskMessages(runtime, restored, tasks)).toBe(restored);
});

test("saving image previews restore immediately without completing the task", () => {
    const original = conversations(assistant({ mode: "image", status: "pending" }));
    const saving = task({ type: "canvas_image", mediaStage: "download", previewUrl: "/api/tasks/task-1/image-preview" });
    const restored = reconcileCreationTaskMessages(runtime, original, [saving]);
    const message = restored[0].messages[1];
    expect(message.generationPreviewUrls).toEqual([saving.previewUrl!]);
    expect(message.status).toBe("pending");
    expect(message.generationMediaStage).toBe("download");
    expect(reconcileCreationTaskMessages(runtime, restored, [saving])).toBe(restored);
    const completed = reconcileCreationTaskMessages(runtime, restored, [{ ...saving, status: "succeeded", creationResultUrls: ["/api/resources/saved/file"] }]);
    expect(completed[0].messages[1].status).toBe("done");
    expect(completed[0].messages[1].resultUrls).toEqual(["/api/resources/saved/file"]);
});

function task(overrides: Partial<PersistedCreationTask> = {}): PersistedCreationTask {
    return { id: "task-1", type: "canvas_video", status: "running", prompt: "镜头", attempts: 1, createdAt: at, updatedAt: "2026-10-27T11:02:00.000Z", ...overrides };
}

function assistant(overrides: Partial<CreationMessage> = {}): CreationMessage {
    return { id: "assistant-1", role: "assistant", mode: "video", content: "", createdAt: at, taskIds: ["task-1"], ...overrides };
}

function conversations(message: CreationMessage): CreationConversation[] {
    return [{ id: "conversation-1", title: "镜头", updatedAt: at, messages: [{ id: "user-1", role: "user", mode: "video", content: "镜头", createdAt: at }, message] }];
}

const messageOf = (value: CreationConversation[]) => value[0].messages[1];

describe("首页创作：页面没跟上 ≠ 生成失败", () => {
    test("手动取回有上游回执但缺少结果的旧视频，普通刷新和其他失败保持只读", async () => {
        const failed = task({ status: "failed", providerRequestId: "original-provider-job", error: "声明式协议已完成但没有返回结果" });
        const saved = task({ status: "succeeded", resultJson: JSON.stringify({ video: { storageKey: "resource:clip" } }) });
        const originalAdapter = apiClient.defaults.adapter;
        const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
        const requests: string[] = [];
        if (typeof globalThis.window?.dispatchEvent !== "function") Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
        apiClient.defaults.adapter = async (config) => {
            requests.push(`${config.method} ${config.url}`);
            return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { task: saved, recovered: true, billingSettled: true, providerStatus: "succeeded" } } };
        };
        try {
            const { signal } = new AbortController();
            for (const other of [saved, task(), { ...failed, type: "canvas_image" }, { ...failed, error: "内容审核失败" }, { ...failed, canRecoverMedia: true }, { ...failed, providerRequestId: "" }]) {
                expect(await recoverMissingVideoResult(other, signal)).toBeUndefined();
            }
            const recovery = await recoverMissingVideoResult(failed, signal);
            expect(recovery?.task).toEqual(saved);
            expect(requests).toEqual(["post /tasks/task-1/query-provider"]);
        } finally {
            apiClient.defaults.adapter = originalAdapter;
            if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
            else Reflect.deleteProperty(globalThis, "window");
        }
    });

    test("轮询中断后任务仍在跑：失败消息回到生成中，并带上真实阶段与进度", () => {
        const next = messageOf(reconcileCreationTaskMessages(runtime, conversations(assistant({ status: "error", errorKind: "sync", error: "网络异常。", content: "生成失败" })), [task({ stage: "上游生成中", progress: 40 })]));
        expect(next).toMatchObject({ status: "pending", generationStatus: "running", generationStage: "上游生成中", generationProgress: 40 });
        expect(next.error).toBeUndefined();
        expect(next.errorKind).toBeUndefined();
        expect(next.content).toBe("");
    });

    test("旧版本未分类的“网络异常”失败，在任务成功后补回作品", () => {
        const legacy = assistant({ status: "error", error: "网络异常。", content: "生成失败" });
        expect(creationMessageNeedsResultSync(legacy)).toBe(true);
        const next = messageOf(reconcileCreationTaskMessages(runtime, conversations(legacy), [task({ status: "succeeded", creationResultStorageKeys: ["resource:video-1"] })]));
        expect(next).toMatchObject({ status: "done", content: "视频已生成", resultStorageKeys: ["resource:video-1"] });
        expect(next.error).toBeUndefined();
    });

    test("任务成功但结果暂时读不出来：保持“结果待同步”，不引导重新生成", () => {
        const next = messageOf(reconcileCreationTaskMessages(runtime, conversations(assistant({ status: "pending", syncInterrupted: true })), [task({ status: "succeeded", creationError: "Failed to fetch" })]));
        expect(next).toMatchObject({ status: "error", errorKind: "sync", error: "网络异常。" });
        expect(next.syncInterrupted).toBeUndefined();
        expect(creationMessageNeedsResultSync(next)).toBe(true);
    });

    test("后端确认失败：标记为任务失败；作品已生成可重新保存时保留入口", () => {
        const next = messageOf(reconcileCreationTaskMessages(runtime, conversations(assistant({ status: "pending" })), [task({ status: "failed", error: "作品已生成，但保存未完成：上传 OSS", mediaStage: "upload", canRecoverMedia: true })]));
        expect(next).toMatchObject({ status: "error", errorKind: "task", mediaRecoverable: true });
        expect(creationMessageNeedsResultSync(next)).toBe(false);
    });

    test("后端已确认失败的消息不会被之后的快照改写", () => {
        const source = conversations(assistant({ status: "error", errorKind: "task", error: "模型服务处理失败" }));
        expect(reconcileCreationTaskMessages(runtime, source, [task({ status: "succeeded", creationResultStorageKeys: ["resource:video-1"] })])).toBe(source);
    });

    test("声明式协议缺少结果地址时，后台转存后可以补回同一任务结果", () => {
        const source = conversations(assistant({ status: "error", errorKind: "task", error: "声明式协议已完成但没有返回结果" }));
        expect(creationMessageNeedsResultSync(source[0].messages[1])).toBe(true);
        const next = messageOf(reconcileCreationTaskMessages(runtime, source, [task({ status: "succeeded", creationResultStorageKeys: ["resource:video-1"] })]));
        expect(next).toMatchObject({ status: "done", resultStorageKeys: ["resource:video-1"] });
    });

    test("阶段和进度没有变化时不产生新对象，避免每次轮询都重写本地记录", () => {
        const source = conversations(assistant({ status: "pending", generationStatus: "running", generationStage: "上游生成中", generationProgress: 40 }));
        expect(reconcileCreationTaskMessages(runtime, source, [task({ stage: "上游生成中", progress: 40 })])).toBe(source);
    });

    test("多图任务要等全部任务快照到齐才下结论", () => {
        const source = conversations(assistant({ mode: "image", status: "pending", taskIds: ["task-a", "task-b"] }));
        const first = task({ id: "task-a", type: "canvas_image", status: "succeeded", creationResultStorageKeys: ["resource:a"], clientContext: { conversationId: "conversation-1", messageId: "assistant-1", batchIndex: 0, batchCount: 2 } });
        expect(messageOf(reconcileCreationTaskMessages(runtime, source, [first]))).toMatchObject({ status: "pending", generationImages: [{ id: "task-a", status: "succeeded" }, undefined] });
        const second = task({ id: "task-b", type: "canvas_image", status: "failed", error: "上游拒绝", clientContext: { conversationId: "conversation-1", messageId: "assistant-1", batchIndex: 1, batchCount: 2 } });
        expect(messageOf(reconcileCreationTaskMessages(runtime, source, [first, second]))).toMatchObject({ status: "done", resultStorageKeys: ["resource:a"], content: "1 张图片已生成，1 张失败" });
    });

    test("批量生成中单张先完成不会提前结束消息，慢任务结果随后合并", () => {
        const source = conversations(assistant({ mode: "image", status: "pending", taskIds: ["task-a", "task-b"] }));
        const first = task({ id: "task-a", type: "canvas_image", status: "succeeded", creationResultStorageKeys: ["resource:a"], clientContext: { conversationId: "conversation-1", messageId: "assistant-1", batchIndex: 0, batchCount: 2 } });
        const secondRunning = task({ id: "task-b", type: "canvas_image", status: "running", clientContext: { conversationId: "conversation-1", messageId: "assistant-1", batchIndex: 1, batchCount: 2 } });
        const partial = reconcileCreationTaskMessages(runtime, source, [first, secondRunning]);
        expect(messageOf(partial).status).toBe("pending");
        expect(messageOf(partial).resultStorageKeys).toBeUndefined();

        const second = { ...secondRunning, status: "succeeded" as const, creationResultStorageKeys: ["resource:b"] };
        expect(messageOf(reconcileCreationTaskMessages(runtime, partial, [first, second]))).toMatchObject({ status: "done", resultStorageKeys: ["resource:a", "resource:b"] });
    });

    test("后完成任务汇总时保留之前已物化的结果", () => {
        const source = conversations(assistant({ mode: "image", status: "pending", taskIds: ["task-a", "task-b"], resultStorageKeys: ["resource:a"] }));
        const first = task({ id: "task-a", type: "canvas_image", status: "succeeded", clientContext: { conversationId: "conversation-1", messageId: "assistant-1", batchIndex: 0, batchCount: 2 } });
        const second = task({ id: "task-b", type: "canvas_image", status: "succeeded", creationResultStorageKeys: ["resource:b"], clientContext: { conversationId: "conversation-1", messageId: "assistant-1", batchIndex: 1, batchCount: 2 } });
        expect(messageOf(reconcileCreationTaskMessages(runtime, source, [first, second]))).toMatchObject({ status: "done", resultStorageKeys: ["resource:a", "resource:b"] });
    });

    test("手动重新获取可以重算已完成但没有可预览结果的消息", () => {
        const source = conversations(assistant({ status: "done", content: "视频已生成" }));
        const snapshot = [task({ status: "succeeded", creationResultStorageKeys: ["resource:video-1"] })];
        expect(reconcileCreationTaskMessages(runtime, source, snapshot)).toBe(source);
        expect(messageOf(reconcileCreationTaskMessages(runtime, source, snapshot, { reviveMessageIds: new Set(["assistant-1"]) }))).toMatchObject({ status: "done", resultStorageKeys: ["resource:video-1"] });
    });

    test("文本消息恢复监听拿到进行中状态后收起连接中断提示", () => {
        const source = conversations(assistant({ mode: "text", status: "pending", syncInterrupted: true, content: "第一段" }));
        const next = messageOf(reconcileCreationTaskMessages(runtime, source, [task({ type: "canvas_text" })]));
        expect(next.syncInterrupted).toBeUndefined();
        expect(next).toMatchObject({ status: "pending", content: "第一段" });
    });
});

describe("首页创作恢复监听范围", () => {
    test("生成中、结果待同步与旧版本失败继续跟进；后端确认失败的不再订阅", () => {
        const stored = [
            {
                id: "conversation-1",
                messages: [
                    { id: "pending", role: "assistant" as const, mode: "video", status: "pending", taskIds: ["task-pending"] },
                    { id: "sync", role: "assistant" as const, mode: "video", status: "error", errorKind: "sync", taskIds: ["task-sync"] },
                    { id: "legacy", role: "assistant" as const, mode: "video", status: "error", taskIds: ["task-legacy"] },
                    { id: "failed", role: "assistant" as const, mode: "video", status: "error", errorKind: "task", error: "模型服务处理失败", taskIds: ["task-failed"] },
                    { id: "recoverable", role: "assistant" as const, mode: "video", status: "error", errorKind: "task", error: "声明式协议已完成但没有返回结果", taskIds: ["task-recoverable"] },
                    { id: "done", role: "assistant" as const, mode: "video", status: "done", taskIds: ["task-done"] },
                ],
            },
        ];
        expect(pendingCreationTaskIds(stored)).toEqual(["task-pending", "task-sync", "task-legacy", "task-recoverable"]);
    });
});
