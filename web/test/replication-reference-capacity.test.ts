import { expect, test } from "bun:test";
import { replicationReferenceCapacity, replicationReferenceTotalLimit } from "@/pages/ecommerce/video/replication-reference-capacity";

const images = (category: string, count: number) => Array.from({ length: count }, () => ({ category }));
const limits = { maxImages: 9, totalLimit: 9, editMode: true, generateAudio: true, maxAudios: 3, audioMode: "keep", voiceCount: 0 };
test("JW reserves original video and generated voice, then fits supplementary product angles without dropping facts", () => {
    expect(replicationReferenceTotalLimit("lec-video", "lec-jw-seedance-2-0-fast")).toBe(9);
    expect(replicationReferenceTotalLimit("lec-video", "wan3.0")).toBe(0);
    const result = replicationReferenceCapacity({ ...limits, images: [...images("product_image", 4), ...images("model_image", 3), ...images("product_detail_image", 1), ...images("packaging_image", 1)] });
    expect(result).toEqual({ imageLimit: 7, minimumImages: 7, reserved: 2, imageCount: 7, fits: true });
});
test("unrelated identities and factual images are never counted as mergeable", () => {
    const result = replicationReferenceCapacity({ ...limits, voiceCount: 2, images: [...images("model_image", 3), ...images("product_detail_image", 3), ...images("packaging_image", 1)] });
    expect(result.imageLimit).toBe(6);
    expect(result.minimumImages).toBe(7);
    expect(result.fits).toBe(false);
});
