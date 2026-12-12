import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Window } from "happy-dom";
import localforage from "localforage";
import { setActiveUserScope } from "../src/lib/user-scope";
import { emptyEcommerceDraft } from "../src/services/api/ecommerce";
import { http } from "../src/services/api/request";
import { clearDetailRecognition, deliverDetailRecognition, readDetailRecognition } from "../src/pages/shop/detail-recognition-recovery";
import type { GenerationTask } from "../src/services/api/task-center";

const dom = new Window({ url: "http://localhost" });
const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", { configurable: true, value: dom });
const values = new Map<string, string>();
let failWrite = false;
const read = spyOn(localforage, "getItem").mockImplementation(async (key) => (values.get(key) as never) || null);
const write = spyOn(localforage, "setItem").mockImplementation(async (key, value) => {
    if (failWrite) throw new Error("storage failed");
    values.set(key, String(value));
    return value;
});
const remove = spyOn(localforage, "removeItem").mockImplementation(async (key) => {
    values.delete(key);
});
const get = spyOn(http, "get");
const receipt = { id: "original-submission", source: emptyEcommerceDraft(), inputSignature: "input", settingsSignature: "settings" };
const task: GenerationTask = { id: "original-task", type: "canvas_text", status: "running", prompt: "商品识别", attempts: 1, createdAt: "2026-11-26", updatedAt: "2026-11-26" };
beforeEach(() => {
    values.clear();
    failWrite = false;
    setActiveUserScope("owner");
});
afterAll(() => {
    for (const spy of [read, write, remove, get]) spy.mockRestore();
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
    dom.happyDOM.abort();
});

test("提交响应丢失后从磁盘恢复同一编号；拿到任务编号后只查询不重提", async () => {
    await expect(
        deliverDetailRecognition("owner", receipt, async () => {
            throw new Error("lost response");
        }),
    ).rejects.toThrow("lost response");
    const restored = await readDetailRecognition("owner");
    expect(restored).toEqual(receipt);
    let submitted = 0;
    await deliverDetailRecognition("owner", restored!, async () => {
        submitted++;
        return task;
    });
    const afterRefresh = await readDetailRecognition("owner");
    get.mockResolvedValue({ ...task, status: "succeeded" } as never);
    const completed = await deliverDetailRecognition("owner", afterRefresh!, async () => {
        submitted++;
        return task;
    });
    expect(completed.status).toBe("succeeded");
    expect(submitted).toBe(1);
    expect(get).toHaveBeenLastCalledWith("/tasks/original-task", { signal: undefined, timeout: 20000 });
});

test("本地凭据写失败不发起收费请求，账号切换不恢复别人的识别", async () => {
    let submitted = false;
    failWrite = true;
    await expect(
        deliverDetailRecognition("owner", receipt, async () => {
            submitted = true;
            return task;
        }),
    ).rejects.toThrow("storage failed");
    expect(submitted).toBe(false);
    failWrite = false;
    await deliverDetailRecognition("owner", receipt, async () => task);
    setActiveUserScope("other");
    expect(await readDetailRecognition("other")).toBeNull();
    await expect(deliverDetailRecognition("owner", receipt, async () => task)).rejects.toThrow("账号已切换");
    setActiveUserScope("owner");
    await clearDetailRecognition("owner", "stale-id");
    expect(await readDetailRecognition("owner")).not.toBeNull();
    await clearDetailRecognition("owner", receipt.id);
    expect(await readDetailRecognition("owner")).toBeNull();
});
