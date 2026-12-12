import { expect, test } from "bun:test";

import { DEFAULT_VIRAL_OPTIONS, EMPTY_INSIGHT } from "../src/pages/ecommerce/video/viral-plan-model";
import { apiClient } from "../src/services/api/request";
import { createVideoReplicationProject, updateVideoReplicationProject, type VideoReplicationProjectPatch } from "../src/services/api/video-replication";

test("project writes omit empty product answers and preserve confirmed product facts", async () => {
    const originalAdapter = apiClient.defaults.adapter;
    const requests: { method?: string; url?: string; body: VideoReplicationProjectPatch }[] = [];
    apiClient.defaults.adapter = async (config) => {
        requests.push({ method: config.method, url: config.url, body: JSON.parse(config.data) });
        return { config, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { id: "draft" } } };
    };

    const insight = { ...EMPTY_INSIGHT, name: "保温杯", features: ["杯盖"] };
    const settings = { ...DEFAULT_VIRAL_OPTIONS, stage: "script" as const, insight };
    const parameters = { generateAudio: true, watermark: false, subtitles: false, faceConsent: false };
    const answers = { "杯盖怎么打开？": "按压开盖" };
    try {
        for (const write of [createVideoReplicationProject, (patch: VideoReplicationProjectPatch) => updateVideoReplicationProject("draft", patch)]) {
            await write({ parameters: { ...parameters, viral: { ...settings, answers: {} } } });
            await write({ parameters: { ...parameters, viral: { ...settings, answers: { "杯盖怎么打开？": "  " } } } });
            await write({ parameters: { ...parameters, viral: { ...settings, insight: { ...insight, identity: "便携保温杯", unknowns: Object.keys(answers) }, answers } } });
        }
    } finally {
        apiClient.defaults.adapter = originalAdapter;
    }

    expect(requests.map(({ method, url }) => [method, url])).toEqual([...Array.from({ length: 3 }, () => ["post", "/video-replication/projects"]), ...Array.from({ length: 3 }, () => ["patch", "/video-replication/projects/draft"])]);
    for (const index of [0, 1, 3, 4]) {
        const viral = requests[index].body.parameters?.viral;
        expect(viral).not.toHaveProperty("answers");
        expect(viral?.insight).toEqual({ name: "保温杯", category: "", features: ["杯盖"], sellingPoints: [], audience: [], scenarios: [] });
    }
    for (const index of [2, 5]) {
        const viral = requests[index].body.parameters?.viral;
        expect(viral?.answers).toEqual(answers);
        expect(viral?.insight).toMatchObject({ identity: "便携保温杯", unknowns: ["杯盖怎么打开？"] });
    }
});
