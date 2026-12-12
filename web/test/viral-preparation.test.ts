import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { apiClient } from "@/services/api/request";
import { prepareViralVideo, type ViralPrepareInput } from "@/services/api/viral-plan";

test("preparation uses the read-only route and preserves model, dialogue and automatic timing intent", async () => {
    const previous = apiClient.defaults.adapter;
    const calls: Array<{ url?: string; body: any }> = [];
    apiClient.defaults.adapter = async (config) => {
        calls.push({ url: config.url, body: JSON.parse(config.data) });
        return {
            config,
            status: 200,
            statusText: "OK",
            headers: {},
            data: { code: 0, data: { segments: [{ start: 0, end: 18, seconds: 20, prompt: "完整台词" }], actualDuration: 18, estimatedCredits: 40, autoFit: true, adjustments: ["已延长至 18 秒"] } },
        };
    };
    const base: ViralPrepareInput = {
        autoFit: true,
        scriptId: "script",
        segments: [],
        voiceResourceIds: [],
        model: "wan3.0",
        channelId: "system",
        ratio: "9:16",
        resolution: "720P",
        shotSeconds: [10, 20],
        generateAudio: true,
        maxReferenceImages: 9,
        maxReferenceAudios: 1,
        estimatedCredits: 0,
    };
    try {
        const prepared = await prepareViralVideo("project/id", base);
        expect(prepared.actualDuration).toBe(18);
        expect(prepared.estimatedCredits).toBe(40);
        const text = "台词和商品约束".repeat(1500);
        await prepareViralVideo("project/id", { ...base, autoFit: false, referenceLayout: "layout-hash", segments: [{ seconds: 20, prompt: text }] });
        expect(calls.map((call) => call.url)).toEqual(["/video-replication/projects/project%2Fid/viral-prepare", "/video-replication/projects/project%2Fid/viral-prepare"]);
        expect(calls[0].body).toMatchObject({ autoFit: true, segments: [], model: "wan3.0" });
        expect(calls[0].body).not.toHaveProperty("idempotencyKey");
        expect(calls[1].body.segments[0].prompt).toBe(text);
        expect(calls[1].body.referenceLayout).toBe("layout-hash");
    } finally {
        apiClient.defaults.adapter = previous;
    }
});

test("model preparation rejects late responses, invalidates old prices, and recovers after a retry", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/viral-preparation.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 20000 });
    expect(result.exitCode, new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr)).toBe(0);
}, 20000);
