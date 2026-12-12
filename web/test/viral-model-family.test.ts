import { expect, test } from "bun:test";
import { viralModelFamily, viralModelsCompatible } from "@/pages/ecommerce/video/viral-model-family";

test("Seedance versions share analysis while other families require it again", () => {
    expect(viralModelFamily("seedance2.0-yx-vt")).toBe("seedance");
    expect(viralModelFamily("seendance2.5")).toBe("seedance");
    expect(viralModelsCompatible({ modelFamily: "seedance", modelKey: "seedance2.0-yx-vt", channelId: "a" }, { modelKey: "seedance-2.5", channelId: "b" })).toBe(true);
    expect(viralModelsCompatible({ modelFamily: "seedance" }, { modelKey: "wan-3" })).toBe(false);
    expect(viralModelsCompatible({ modelFamily: "seedance" }, { modelKey: "kling-v3" })).toBe(false);
    expect(viralModelFamily("gemini-omni-veo")).toBe("gemini-omni");
    expect(viralModelFamily("kling-omni")).toBe("kling");
});

test("unknown families require the exact saved model identity", () => {
    const saved = { modelFamily: "unknown:custom", modelKey: "custom", channelId: "a" };
    expect(viralModelsCompatible(saved, { modelKey: "custom", channelId: "a" })).toBe(true);
    expect(viralModelsCompatible(saved, { modelKey: "other", channelId: "a" })).toBe(false);
    expect(viralModelsCompatible(saved, { modelKey: "custom", channelId: "b" })).toBe(false);
    expect(viralModelsCompatible({ logicalModelId: "logical-a" }, { logicalModelId: "logical-a" })).toBe(true);
    expect(viralModelsCompatible({}, {})).toBe(false);
});
