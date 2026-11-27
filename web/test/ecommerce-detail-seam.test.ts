import { describe, expect, test } from "bun:test";
import { matchDetailEdge } from "@/pages/ecommerce/detail-seam";
import {
    commerceOutputLayoutReference,
    commerceReferenceImageInstruction,
    commerceReferenceInstruction,
    normalizeReferenceDraft,
    validateCommerceReferencePlan,
} from "@/pages/ecommerce/reference-plan";
import { emptyEcommerceDraft, type EcommerceDraft, type EcommercePlan, type EcommercePlanImage } from "@/services/api/ecommerce";

describe("detail seam matching", () => {
    test("a horizontal gradient joins at every column, keeping text and pixels beyond the transition intact", () => {
        const width = 80, half = 10, rgba = new Uint8ClampedArray(width * half * 2 * 4);
        const at = (x: number, y: number) => (y * width + x) * 4;
        for (let y = 0; y < 2 * half; y++) {
            for (let x = 0; x < width; x++) {
                const shade = 70 + x + (y < half ? 0 : 60);
                rgba.set([shade, shade - 10, 180, 255], at(x, y));
            }
        }
        const letter = at(40, half + 4);
        rgba.set([12, 12, 12, 255], letter);
        const original = rgba.slice();
        matchDetailEdge(rgba, width, half);
        for (let x = 0; x < width; x++) {
            const end = at(x, half - 1), start = at(x, half);
            expect([...rgba.slice(end, end + 4)]).toEqual([...rgba.slice(start, start + 4)]);
        }
        expect(rgba.slice(letter, letter + 4)).toEqual(original.slice(letter, letter + 4));
        expect(rgba.slice(0, width * 4)).toEqual(original.slice(0, width * 4));
        expect(rgba.slice(-width * 4)).toEqual(original.slice(-width * 4));
    });

    test("protects high-contrast contours hitting the seam and ignores transparent edge pixels", () => {
        const width = 40, half = 8, rgba = new Uint8ClampedArray(width * half * 2 * 4);
        const at = (x: number, y: number) => (y * width + x) * 4;
        for (let y = 0; y < 2 * half; y++) {
            for (let x = 0; x < width; x++) {
                const v = y < half ? 220 : 160;
                rgba.set([v, v, v, 255], at(x, y));
            }
        }
        // Sharp dark object contour immediately above the cut at x=10
        rgba.set([10, 10, 10, 255], at(10, half - 1));
        // Transparent seam pixel at x=20
        rgba.set([220, 220, 220, 0], at(20, half - 1));
        const original = rgba.slice();
        matchDetailEdge(rgba, width, half);
        expect([...rgba.slice(at(10, half - 1), at(10, half - 1) + 4)]).toEqual([...original.slice(at(10, half - 1), at(10, half - 1) + 4)]);
        expect([...rgba.slice(at(20, half - 1), at(20, half - 1) + 4)]).toEqual([...original.slice(at(20, half - 1), at(20, half - 1) + 4)]);
        // Ordinary background column x=5 still meets cleanly
        expect([...rgba.slice(at(5, half - 1), at(5, half - 1) + 4)]).toEqual([...rgba.slice(at(5, half), at(5, half) + 4)]);
    });
});

function baseDraft(overrides: Partial<EcommerceDraft> = {}): EcommerceDraft {
    return {
        ...emptyEcommerceDraft(),
        productName: "便携榨汁杯",
        imageType: "detail",
        count: 3,
        referenceMode: "detail",
        references: [{ resourceId: "product-1", role: "primary", name: "主图.png" }],
        layoutReferences: [
            { resourceId: "ref-1", role: "style", name: "参考1.png" },
            { resourceId: "ref-2", role: "competitor", name: "参考2.png" },
        ],
        ...overrides,
    };
}

function makePlanImage(index: number, overrides: Partial<EcommercePlanImage> = {}): EcommercePlanImage {
    return {
        id: `img-${index}`,
        imageType: "detail",
        platform: "taobao",
        language: "zh-CN",
        goal: `第${index}屏`,
        theme: `主题${index}`,
        composition: "居中构图",
        mainVisual: "真实商品",
        verifiedClaims: "",
        copy: "简洁文案",
        lighting: "自然光",
        fidelity: "真实外形",
        prompt: "按原图重绘",
        negativePrompt: "",
        imageModel: "image-model",
        ratio: "3:4",
        resolution: "2k",
        ...overrides,
    };
}

describe("commerceReferenceInstruction and layout/detail reference validation", () => {
    test("layout mode maps outputs cyclically, requires referenceObservations, and validates limits", () => {
        const draft = baseDraft({ referenceMode: "layout", count: 3, imageType: "set" });
        expect(commerceOutputLayoutReference(draft, 0)?.resourceId).toBe("ref-1");
        expect(commerceOutputLayoutReference(draft, 1)?.resourceId).toBe("ref-2");
        expect(commerceOutputLayoutReference(draft, 2)?.resourceId).toBe("ref-1");

        const instruction = commerceReferenceInstruction(draft);
        expect(instruction).toContain("referenceObservations");
        expect(instruction).toContain("第 1 张→ref-1、第 2 张→ref-2、第 3 张→ref-1");

        const imageInstruction = commerceReferenceImageInstruction(draft, makePlanImage(1, { layoutReferenceId: "ref-2" }));
        expect(imageInstruction).toContain("最后一张附图（ref-2）是本张成片的版式参考");

        // Reject > 10 layout refs
        const eleven = baseDraft({
            referenceMode: "layout",
            layoutReferences: Array.from({ length: 11 }, (_, i) => ({ resourceId: `ref-${i + 1}`, role: "style" as const })),
        });
        expect(() => normalizeReferenceDraft(eleven)).toThrow("最多可上传 10 张参考图");

        // Reject product/reference overlap
        const overlap = baseDraft({
            referenceMode: "layout",
            layoutReferences: [{ resourceId: "product-1", role: "style" }],
        });
        expect(() => normalizeReferenceDraft(overlap)).toThrow("商品图与参考图不能使用同一张图片");

        // Validate referenceObservations coverage
        const validPlan: EcommercePlan = {
            productSummary: "商品摘要",
            confirmedFacts: [],
            uncertainFacts: [],
            visualStrategy: "视觉策略",
            qualityChecks: [],
            referenceSummary: "版式参考摘要",
            referenceObservations: [
                { resourceId: "ref-1", layout: "左文右图", visual: "浅色自然光" },
                { resourceId: "ref-2", layout: "上文下图", visual: "木桌生活场景" },
            ],
            images: [makePlanImage(1), makePlanImage(2), makePlanImage(3)],
        };
        expect(() => validateCommerceReferencePlan(validPlan, draft)).not.toThrow();
        expect(() => validateCommerceReferencePlan({ ...validPlan, referenceObservations: validPlan.referenceObservations!.slice(0, 1) }, draft)).toThrow("未覆盖每张上传图片");
    });

    test("detail mode emits detailScreenCount, productView, and bottomJoin guidance and validates them", () => {
        const autoDraft = baseDraft({
            detailScreenCount: 0,
            layoutReferences: [{ resourceId: "ref-1", role: "style" }],
        });
        const autoInstruction = commerceReferenceInstruction(autoDraft);
        expect(autoInstruction).toContain("最多 20 张");
        expect(autoInstruction).toContain("bottomJoin");
        expect(autoInstruction).toContain("productView");

        const fixedDraft = baseDraft({
            detailScreenCount: 2,
            layoutReferences: [{ resourceId: "ref-1", role: "style" }],
        });
        const fixedInstruction = commerceReferenceInstruction(fixedDraft);
        expect(fixedInstruction).toContain("恰好 2 张");
        expect(fixedInstruction).toContain("bottomJoin");

        const standardInstruction = commerceReferenceInstruction(baseDraft({ layoutReferences: [{ resourceId: "ref-1", role: "style" }] }));
        expect(standardInstruction).toContain("productView");
        expect(standardInstruction).toContain("bottomJoin");

        const plan: EcommercePlan = {
            productSummary: "商品摘要",
            confirmedFacts: [],
            uncertainFacts: [],
            visualStrategy: "视觉策略",
            qualityChecks: [],
            referenceSummary: "长图分析",
            images: [
                makePlanImage(1, {
                    referenceScreen: {
                        sourceResourceId: "ref-1",
                        screenIndex: 1,
                        top: 0,
                        bottom: 0.5,
                        content: "首屏卖点",
                        layout: "上文下图",
                        visual: "暖米色渐变背景",
                        productView: "whole",
                        bottomJoin: "底边左中右为一致暖米色 #F3ECE2 渐变向下延续",
                    },
                }),
                makePlanImage(2, {
                    referenceScreen: {
                        sourceResourceId: "ref-1",
                        screenIndex: 2,
                        top: 0.5,
                        bottom: 1,
                        content: "原料与生活氛围",
                        layout: "全幅环境图配底部说明",
                        visual: "鲜果与清晨桌景",
                        productView: "none",
                    },
                }),
            ],
        };
        expect(() => validateCommerceReferencePlan(plan, fixedDraft)).not.toThrow();

        // Missing bottomJoin on non-final screen rejected when detailScreenCount is set
        const missingJoin = structuredClone(plan);
        delete missingJoin.images[0].referenceScreen!.bottomJoin;
        expect(() => validateCommerceReferencePlan(missingJoin, fixedDraft)).toThrow("第1屏");

        // Invalid productView rejected
        const badView = structuredClone(plan);
        badView.images[0].referenceScreen!.productView = "invalid" as never;
        expect(() => validateCommerceReferencePlan(badView, fixedDraft)).toThrow("第1屏");

        // Mismatched detailScreenCount rejected
        expect(() => validateCommerceReferencePlan(plan, { ...fixedDraft, detailScreenCount: 3 })).toThrow("长图出图张数与所选设置不一致");
    });
});
