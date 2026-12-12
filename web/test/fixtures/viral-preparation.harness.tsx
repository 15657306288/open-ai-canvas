import { afterAll, expect, mock, test } from "bun:test";
import { Window } from "happy-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ViralPrepareInput, ViralPreparedVideo } from "@/services/api/viral-plan";

const dom = new Window({ url: "https://audit.invalid/shop/script" });
const original = new Map<string, PropertyDescriptor | undefined>();
for (const key of ["window", "document", "navigator", "HTMLElement", "Node", "IS_REACT_ACT_ENVIRONMENT"]) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : key === "window" ? dom : Reflect.get(dom, key) });
}
type Pending = { input: ViralPrepareInput; signal?: AbortSignal; resolve: (value: ViralPreparedVideo) => void; reject: (reason: Error) => void };
const pending: Pending[] = [];
mock.module("@/services/api/viral-plan", () => ({ prepareViralVideo: (_id: string, input: ViralPrepareInput, signal?: AbortSignal) => new Promise<ViralPreparedVideo>((resolve, reject) => pending.push({ input, signal, resolve, reject })) }));
const { useViralPreparation } = await import("@/pages/ecommerce/video/use-viral-preparation");
const input: ViralPrepareInput = {
    autoFit: true,
    scriptId: "script",
    segments: [],
    voiceResourceIds: [],
    model: "seedance",
    ratio: "9:16",
    resolution: "720P",
    shotSeconds: [15],
    generateAudio: true,
    maxReferenceImages: 9,
    maxReferenceAudios: 1,
    estimatedCredits: 0,
};
const response = (duration: number): ViralPreparedVideo => ({ autoFit: true, actualDuration: duration, segments: [{ start: 0, end: duration, seconds: duration, prompt: "台词完整保留" }], estimatedCredits: duration * 2, adjustments: ["已按台词延长"] });
let current: ReturnType<typeof useViralPreparation>;
function Harness({ model, text = "" }: { model: string; text?: string }) {
    current = useViralPreparation("project", { ...input, model, ...(text ? { autoFit: false, segments: [{ seconds: 30, prompt: text }] } : {}) }, true);
    return <output>{current.prepared?.estimatedCredits ?? "pending"}</output>;
}
test("only the newest model plan and full text are accepted", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    const render = async (model: string, text = "") => {
        await act(async () => root.render(<Harness model={model} text={text} />));
    };
    const dispatch = async () => {
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 280));
        });
    };
    try {
        await render("seedance");
        await dispatch();
        expect(pending.length).toBe(1);
        await render("wan3.0");
        expect(current!.prepared).toBeUndefined();
        expect(current!.loading).toBe(true);
        expect(pending[0].signal?.aborted).toBe(true);
        await dispatch();
        await act(async () => pending[1].resolve(response(24)));
        expect(current!.prepared?.actualDuration).toBe(24);
        expect(current!.prepared?.estimatedCredits).toBe(48);
        await act(async () => pending[0].resolve(response(15)));
        expect(current!.prepared?.estimatedCredits).toBe(48);
        const longText = "完整台词与商品约束".repeat(1000);
        await render("wan3.0", longText);
        expect(current!.prepared).toBeUndefined();
        await dispatch();
        expect(pending[2].input.segments[0].prompt).toBe(longText);
        await act(async () => pending[2].reject(new Error("请检查模型素材容量")));
        expect(current!.error).toBe("请检查模型素材容量");
        await act(async () => current!.retry());
        await dispatch();
        expect(pending[3].input.segments[0].prompt).toBe(longText);
        await act(async () => pending[3].resolve(response(30)));
        expect(current!.error).toBe("");
        expect(current!.prepared?.estimatedCredits).toBe(60);
        await render("seedance");
        await render("wan3.0", longText);
        expect(current!.prepared).toBeUndefined();
        expect(current!.loading).toBe(true);
        await dispatch();
        await act(async () => pending[4].resolve(response(32)));
        expect(current!.prepared?.estimatedCredits).toBe(64);
    } finally {
        await act(async () => root.unmount());
    }
});
afterAll(() => {
    mock.restore();
    for (const [key, value] of original) value ? Object.defineProperty(globalThis, key, value) : Reflect.deleteProperty(globalThis, key);
    void dom.happyDOM.abort();
});
