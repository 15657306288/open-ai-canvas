import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import localforage from "localforage";
import { Window } from "happy-dom";
import { setActiveUserScope } from "../src/lib/user-scope";
import { loadWorkbenchBatches, saveWorkbenchBatch, removeWorkbenchBatch, type LocalBatch } from "../src/services/workbench-submission-recovery";

const dom = new Window({ url: "http://localhost" });
const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", { configurable: true, value: dom });
const memory = new Map<string, string>();
const spies = [
    spyOn(localforage, "keys").mockImplementation(async () => [...memory.keys()]),
    spyOn(localforage, "getItem").mockImplementation(async (key) => (memory.get(key) as never) || null),
    spyOn(localforage, "setItem").mockImplementation(async (key, value) => {
        memory.set(key, String(value));
        return value;
    }),
    spyOn(localforage, "removeItem").mockImplementation(async (key) => {
        memory.delete(key);
    }),
];
beforeEach(() => {
    memory.clear();
    setActiveUserScope("owner");
});
afterAll(() => {
    spies.forEach((spy) => spy.mockRestore());
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
    dom.happyDOM.abort();
});
const batch: LocalBatch = {
    id: "original-batch",
    createdAt: "2026-11-26",
    prompt: "商品视频",
    modelLabel: "video",
    parameters: { seconds: 5 },
    plan: [1, 1],
    states: ["created", "submitting"],
    receipts: { 0: { id: "accepted", status: "running", type: "canvas_video", attempts: 1, createdAt: "2026-11-26", updatedAt: "2026-11-26" } },
    submitting: true,
    request: {
        kind: "video",
        route: "tasks",
        model: "video",
        channelId: "channel",
        prompt: "商品视频",
        parameters: { seconds: 5 },
        references: [{ id: "ref", resourceId: "product", name: "商品", kind: "image", role: "reference", previewUrl: "blob:temporary", progress: 100, uploading: false }],
        generationConfig: { model: "channel::video", videoSeconds: "5", apiKey: "never-persist", baseUrl: "https://secret.invalid" },
    },
};

test("批量视频刷新后保留已受理任务及待确认槽位，不保存渠道凭据与临时媒体 URL", async () => {
    await saveWorkbenchBatch("owner", batch);
    const raw = [...memory.values()][0];
    expect(raw).not.toContain("never-persist");
    expect(raw).not.toContain("secret.invalid");
    expect(raw).not.toContain("blob:");
    const restored = await loadWorkbenchBatches("owner", "video");
    expect(restored[0]).toMatchObject({ id: batch.id, submitting: false, states: ["created", "failed"], receipts: { 0: { id: "accepted" } }, request: { generationConfig: { model: "channel::video", videoSeconds: "5" } } });
    expect(restored[0].request.references[0].resourceId).toBe("product");
    expect(await loadWorkbenchBatches("owner", "image")).toEqual([]);
});
test("账号隔离且串行保存不允许旧快照覆盖新回执", async () => {
    const first = saveWorkbenchBatch("owner", batch);
    const second = saveWorkbenchBatch("owner", { ...batch, states: ["created", "created"], receipts: { ...batch.receipts, 1: { ...batch.receipts[0], id: "second" } }, submitting: false });
    await Promise.all([first, second]);
    setActiveUserScope("other");
    expect(await loadWorkbenchBatches("owner", "video")).toEqual([]);
    expect(await loadWorkbenchBatches("other", "video")).toEqual([]);
    setActiveUserScope("owner");
    expect((await loadWorkbenchBatches("owner", "video"))[0].receipts[1].id).toBe("second");
    await removeWorkbenchBatch("owner", batch.id);
    expect(await loadWorkbenchBatches("owner", "video")).toEqual([]);
});
