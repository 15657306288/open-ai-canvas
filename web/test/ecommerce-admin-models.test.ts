import { expect, test } from "bun:test";
import { defaultModelCapabilityConfig } from "../src/lib/model-capabilities";
import { modelQuoteRequest, priceTiersForCurrentSelection, systemModelQuoteRequest } from "../src/lib/model-pricing";
import { matchCommerceAdminModel, pickCommerceAdminFallbackModel } from "../src/pages/ecommerce/admin-models";
import { createModelChannel, defaultConfig, selectableModelsByCapability, type AiConfig } from "../src/stores/use-config-store";

// 系统模型已全部是直连渠道模型（没有 logicalModelId）。
function directConfig(): AiConfig {
    const capabilityConfig = defaultModelCapabilityConfig();
    capabilityConfig.text!.references.maxImages = 4;
    const channel = createModelChannel({
        id: "system-zhipu",
        name: "",
        scope: "system",
        baseUrl: "/api/system-zhipu",
        apiKey: "system",
        models: ["glm-5.3-flash", "deepseek-v4-pro"],
        modelCosts: [
            { model: "glm-5.3-flash", capability: "text", billingMode: "fixed_request", unitPriceMicrocredits: 1000, channelModelId: "MODEL_000191", channelId: "system-zhipu", modelKey: "glm-5.3-flash", capabilityConfig },
            { model: "deepseek-v4-pro", capability: "text", billingMode: "fixed_request", unitPriceMicrocredits: 1000, channelModelId: "MODEL_000192", channelId: "system-zhipu", modelKey: "deepseek-v4-pro" },
        ],
    });
    return { ...defaultConfig, channels: [channel] };
}

test("matches the administrator's direct channel model without relying on a quote route", () => {
    const config = directConfig();
    const textModels = selectableModelsByCapability(config, "text");
    expect(matchCommerceAdminModel(config, textModels, { channelModelId: "MODEL_000191", channelId: "system-zhipu", modelKey: "glm-5.3-flash" })).toBe("system-zhipu::glm-5.3-flash");
    // 只有行 ID 也能匹配；渠道 + 模型键也能匹配。
    expect(matchCommerceAdminModel(config, textModels, { channelModelId: "MODEL_000191" })).toBe("system-zhipu::glm-5.3-flash");
    expect(matchCommerceAdminModel(config, textModels, { channelModelId: "renamed-row", channelId: "system-zhipu", modelKey: "deepseek-v4-pro" })).toBe("system-zhipu::deepseek-v4-pro");
    expect(matchCommerceAdminModel(config, textModels, { channelModelId: "MODEL_404", channelId: "other", modelKey: "glm-5.3-flash" })).toBe("");
    expect(matchCommerceAdminModel(config, textModels, { logicalModelId: "logical-1" })).toBe("");
});

test("ecommerce quotes direct text models on the server while generic pickers keep local prices", () => {
    const config = directConfig();
    const requirements = { capability: "text" as const, input: { textCount: 1, imageCount: 2, videoCount: 0, audioCount: 0, characterCount: 0 } };
    expect(modelQuoteRequest(config, "system-zhipu::glm-5.3-flash", "text", requirements)).toBeUndefined();
    expect(systemModelQuoteRequest(config, "system-zhipu::glm-5.3-flash", "text", requirements)).toMatchObject({
        channelId: "system-zhipu",
        modelKey: "glm-5.3-flash",
        intent: { capability: "text", operation: "text_generation", inputs: { image: 2 } },
    });
    const matchedTiers = priceTiersForCurrentSelection(
        [{ selector: { operation: "text_generation" }, resolution: "*", videoSeconds: 0, billingMode: "fixed_request", unitPriceMicrocredits: 1000, inputTokenPriceMicrocredits: 0, outputTokenPriceMicrocredits: 0, cachedTokenPriceMicrocredits: 0 }],
        "text",
        config,
        requirements,
    );
    expect(matchedTiers).toHaveLength(1);
});

test("admin fallback text model prefers system channels over user custom channels", () => {
    const capabilityConfig = defaultModelCapabilityConfig();
    capabilityConfig.text!.references.maxImages = 4;
    const userChannel = createModelChannel({
        id: "user-custom",
        name: "自定义渠道",
        scope: "user",
        baseUrl: "https://example.com/v1",
        apiKey: "secret",
        models: ["custom-vision"],
        modelCosts: [{ model: "custom-vision", capability: "text", billingMode: "fixed_request", unitPriceMicrocredits: 0, capabilityConfig }],
    });
    const systemConfig = directConfig();
    const mixed: AiConfig = { ...systemConfig, channels: [userChannel, ...systemConfig.channels] };
    const textModels = selectableModelsByCapability(mixed, "text");
    expect(pickCommerceAdminFallbackModel(mixed, textModels)).toBe("system-zhipu::glm-5.3-flash");
});
