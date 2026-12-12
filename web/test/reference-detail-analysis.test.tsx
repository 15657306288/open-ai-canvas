import { expect, test, spyOn } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { defaultImageCapabilityConfig } from "../src/lib/model-capabilities";
import { emptyEcommerceDraft, type EcommercePackageSlot } from "../src/services/api/ecommerce";
import { packageSlots, referenceOutputSlots, submitPackageRecognition } from "../src/pages/shop/detail-execution";
import * as generation from "../src/services/api/generation-task";
import * as taskCenter from "../src/services/api/task-center";
import { setActiveUserScope } from "../src/lib/user-scope";
import { defaultModelCapabilityConfig } from "../src/lib/model-capabilities";
import { createModelChannel, defaultConfig, normalizeConfigSnapshot } from "../src/stores/use-config-store";
import { PackageOutputControls } from "../src/pages/shop/shop-auto-package-fields";

const screen = { sourceResourceId: "layout", screenIndex: 1, top: 0, bottom: 0.4, width: 800, height: 800, content: "主视觉", layout: "标题左侧", visual: "灰白背景" };
const slots: EcommercePackageSlot[] = [
    { kind: "detail", ratio: "800:800", referenceScreen: screen },
    { kind: "detail", ratio: "800:1200", referenceScreen: { ...screen, screenIndex: 2, top: 0.4, bottom: 1, height: 1200 } },
];

test("重新识别的真实提交保留分屏协议并清除旧屏数和旧凭证", async () => {
    const profile = defaultModelCapabilityConfig();
    profile.text!.references.maxImages = 24;
    const config = normalizeConfigSnapshot({
        config: { ...defaultConfig, channels: [createModelChannel({ id: "analysis-test", name: "测试识别", scope: "system", models: ["vision"], modelCosts: [{ model: "vision", capability: "text", capabilityConfig: profile }] })] },
    }).config;
    const prepare = spyOn(generation, "prepareBackendGenerationTask").mockResolvedValue({} as Awaited<ReturnType<typeof generation.prepareBackendGenerationTask>>);
    const create = spyOn(taskCenter, "createGenerationTask").mockResolvedValue({ id: "new-analysis" } as taskCenter.GenerationTask);
    setActiveUserScope("reference-owner");
    try {
        await submitPackageRecognition("reference-owner", "submission", config, { ...emptyEcommerceDraft(), imageType: "detail", detailCreationMode: "reference", count: 9, autoPackage: { slots, referenceTaskId: "stale" } }, "analysis-test::vision");
        expect(prepare.mock.calls[0][0].metadata?.ecommerceDraft).toMatchObject({ count: 0, detailScreenCount: 0, referenceMode: "detail", autoPackage: { slots: [], referenceAnalysisVersion: 1 } });
        expect((prepare.mock.calls[0][0].metadata?.ecommerceDraft as { autoPackage: { referenceTaskId?: string } }).autoPackage.referenceTaskId).toBeUndefined();
        expect(create).toHaveBeenCalledTimes(1);
    } finally {
        prepare.mockRestore();
        create.mockRestore();
        setActiveUserScope(null);
    }
});

test("参考创作没有预设九张，分析后的每屏比例独立保留", () => {
    const draft = { ...emptyEcommerceDraft(), imageType: "detail", detailCreationMode: "reference" as const, count: 9, layoutReferences: [{ resourceId: "layout", role: "style" as const }], autoPackage: { slots } };
    expect(packageSlots(draft, ["9:16"])).toEqual([]);
    expect(packageSlots({ ...draft, autoPackage: { slots, referenceTaskId: "analysis" } }, ["9:16"])).toEqual(slots);
    const profile = defaultImageCapabilityConfig();
    expect(referenceOutputSlots(slots, profile, ["1024x1024", "1024x1536"], "1k").slots.map((s) => s.ratio)).toEqual(["1024x1024", "1024x1536"]);
    profile.size.allowCustom = false;
    expect(referenceOutputSlots(slots, profile, ["9:16"], "1k").error).toContain("不支持第 1 屏");
});

test("参考分屏显示原屏比例与预览，不提供增减、统一比例或逐屏比例下拉", () => {
    const html = renderToStaticMarkup(
        <PackageOutputControls
            platform="taobao"
            onPlatformChange={() => {}}
            mainRatios={[]}
            detailRatios={["1:1", "2:3"]}
            onMainRatiosChange={() => {}}
            onDetailRatiosChange={() => {}}
            availableRatios={["1:1", "2:3", "9:16"]}
            model={null}
            showMain={false}
            referenceScreens={slots}
        />,
    );
    expect(html).toContain("已识别 2 屏");
    expect(html).toContain("800:1200");
    expect(html).toContain("参考第 2 屏");
    for (const text of ["增加详情图张数", "减少详情图张数", "全部改为", "指定张数", "详情图第 1 张比例"]) expect(html).not.toContain(text);
});
