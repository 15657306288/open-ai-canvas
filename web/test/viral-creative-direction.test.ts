import { expect, test } from "bun:test";
import { normalizeViralOptions, viralCreativeKey, viralOptionsKey, viralScriptPrompt } from "@/pages/ecommerce/video/viral-plan-model";
import type { ViralCreativeBrief, ViralScript } from "@/services/api/viral-plan";

const brief: ViralCreativeBrief = {
    version: 1, genre: "抗战谍战", era: "1940年代华北", world: "年代写实", medium: "animation-2d",
    visualStyle: "低饱和手绘", artDirection: "粗布衣、旧砖墙、油灯", characters: "联络员与掌柜",
    performance: "克制试探", sound: "低声对白", preserve: ["年代和手绘媒介"], adapt: ["原创情节"],
    uncertainty: [], conflicts: ["现代商品与时代冲突"],
    evidence: [{ video: 1, start: 1, end: 3, observation: "手绘线条与油灯", confidence: "high" }],
};

test("confirmed direction, conflict decision and selected frames survive draft recovery", () => {
    const options = normalizeViralOptions({ format: "drama-commerce", dramaStyle: "reference", creativeBrief: brief, conflictResolution: "商品仅出现在当代片尾", referenceDelivery: "frames", referenceFrameIds: ["frame-1"] });
    const recovered = normalizeViralOptions(JSON.parse(JSON.stringify(options)));
    expect(recovered).toEqual(options);
    expect(viralOptionsKey({ ...recovered, creativeBrief: { ...brief, era: "现代" } })).not.toBe(viralOptionsKey(options));
    expect(viralOptionsKey({ ...recovered, conflictResolution: "穿越" })).not.toBe(viralOptionsKey(options));
    const reordered = { ...brief, evidence: [{ confidence: "high" as const, observation: "手绘线条与油灯", end: 3, start: 1, video: 1 }] };
    expect(viralCreativeKey(reordered)).toBe(viralCreativeKey(brief));
    expect(viralCreativeKey({ ...brief, medium: "live-action" })).not.toBe(viralCreativeKey(brief));
});

test("each compiled segment retains era and medium alignment without replaying other shots", () => {
    const script: ViralScript = { id: "s", title: "暗号", hook: "递出纸条", overview: ["抗战谍战"], sceneLighting: ["油灯低照度"], alignment: ["继承参考 1–3 秒的1940年代服化道与二维手绘"], forbidden: [], shots: [
        { start: 0, end: 8, visual: "联络员递出纸条", camera: "固定中景", voiceover: "", sound: "纸张摩擦" },
        { start: 8, end: 15, visual: "掌柜确认暗号", camera: "近景", voiceover: "", sound: "钟声" },
    ] };
    const prompt = viralScriptPrompt(script, { start: 8, end: 15, seconds: 7 }, 1, 2);
    expect(prompt).toContain("1940年代服化道与二维手绘");
    expect(prompt).toContain("只执行本段 8–15 秒");
    expect(prompt).toContain("掌柜确认暗号");
    expect(prompt).not.toContain("联络员递出纸条");
});
