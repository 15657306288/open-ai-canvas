import { expect, test } from "bun:test";
import { defaultModelCapabilityConfig } from "@/lib/model-capabilities";
import { quoteReplicationTasks } from "@/pages/ecommerce/video/replication-quote";
import { planViralSegments } from "@/pages/ecommerce/video/viral-plan-model";
import { apiClient } from "@/services/api/request";
import { createModelChannel, defaultConfig } from "@/stores/use-config-store";

const capabilityConfig = defaultModelCapabilityConfig("agnes-video", "seedance-2.0");
Object.assign(capabilityConfig.video!, {
    operations: ["reference_to_video"],
    ratios: ["9:16"],
    defaultRatio: "9:16",
    resolutions: ["720p"],
    defaultResolution: "720p",
    duration: { selection: "range", min: 4, max: 15, step: 1, default: 15 },
    generateAudio: { supported: true, default: false },
});
const channel = createModelChannel({
    id: "test-video",
    name: "系统",
    scope: "system",
    apiFormat: "openai",
    models: ["seedance-2.0"],
    modelCosts: [{ model: "seedance-2.0", capability: "video", billingMode: "fixed_request", unitPriceMicrocredits: 5_000_000, capabilityConfig }],
});
const config = { ...defaultConfig, channels: [channel] };

test("script quotes follow per-request or per-second model price, sound and continuation inputs", async () => {
    const original = apiClient.request;
    const calls: Array<{ data: { modelKey: string; intent: { referenceVideoDurationsMs?: number[]; options: { videoSeconds: number; videoGenerateAudio: boolean }; inputs: { image: number; audio: number; video: number } } } }> = [];
    let perSecond = false;
    apiClient.request = (async (request: (typeof calls)[number]) => {
        calls.push(request);
        const seconds = Number(request.data.intent.options.videoSeconds);
        return { status: 200, headers: {}, data: { code: 0, msg: "ok", data: { quote: { billingMode: perSecond ? "per_second" : "fixed_request", amountMicrocredits: perSecond ? seconds * 2_000_000 : 5_000_000, estimated: false } } } };
    }) as typeof apiClient.request;
    try {
        const quote = async (total: number, allowed: number[]) =>
            quoteReplicationTasks({
                config,
                model: "test-video::seedance-2.0",
                ratio: "9:16",
                resolution: "720p",
                seconds: planViralSegments([], total, allowed).map((segment) => segment.seconds),
                referenceCount: 1,
                referenceMode: "reference",
                generateAudio: true,
                audioCount: 1,
                continuationReference: true,
            });
        expect(
            (
                await quote(
                    50,
                    Array.from({ length: 12 }, (_, i) => i + 4),
                )
            ).credits,
        ).toBe(20);
        expect((await quote(60, [15])).credits).toBe(20);
        expect((await quote(50, [15])).credits).toBe(20);
        expect(
            planViralSegments(
                [],
                50,
                Array.from({ length: 26 }, (_, i) => i + 5),
            ).map((segment) => segment.seconds),
        ).toEqual([30, 20]);
        expect(calls.some((call) => call.data.intent.inputs.image === 2)).toBe(true);
        expect(calls.every((call) => call.data.intent.inputs.audio === 1 && call.data.intent.options.videoGenerateAudio === true)).toBe(true);
        perSecond = true;
        expect(
            (
                await quote(
                    50,
                    Array.from({ length: 12 }, (_, i) => i + 4),
                )
            ).credits,
        ).toBe(100);
        expect((await quote(60, [15])).credits).toBe(120);
        calls.length = 0;
        await quoteReplicationTasks({ config, model: "test-video::seedance-2.0", ratio: "9:16", resolution: "720p", seconds: [15, 7], referenceCount: 2, referenceMode: "reference", referenceVideoDurationsMs: [8000, 4000], generateAudio: true });
        expect(calls).toHaveLength(2);
        expect(calls.every((call) => call.data.intent.inputs.video === 2 && JSON.stringify(call.data.intent.referenceVideoDurationsMs) === "[8000,4000]")).toBe(true);
    } finally {
        apiClient.request = original;
    }
});
