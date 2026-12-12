import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { DRAMA_STYLES } from "./drama-styles";

test("every selectable preset ships a distinct real WebP cover", () => {
    const hashes = new Set<string>();
    for (const style of DRAMA_STYLES) {
        assert.equal(style.cover, `/short-drama-styles/v2/${style.id}.webp`);
        const bytes = readFileSync(new URL(`../../../public${style.cover}`, import.meta.url));
        assert.equal(bytes.subarray(0, 4).toString(), "RIFF", style.id);
        assert.equal(bytes.subarray(8, 12).toString(), "WEBP", style.id);
        assert.ok(bytes.length > 2000, style.id);
        const hash = createHash("sha256").update(bytes).digest("hex");
        assert.ok(!hashes.has(hash), `Duplicate cover: ${style.id}`);
        hashes.add(hash);
    }
});
