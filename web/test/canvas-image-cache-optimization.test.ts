import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, test } from "bun:test";

import { canvasImagePreparationStats } from "../src/services/canvas-image-loader";

const imageLoaderSource = readFileSync(resolve(import.meta.dir, "../src/services/canvas-image-loader.ts"), "utf8");
const resourcesApiSource = readFileSync(resolve(import.meta.dir, "../src/services/api/resources.ts"), "utf8");
const nodeMediaContentSource = readFileSync(resolve(import.meta.dir, "../src/components/canvas/canvas-node-media-content.tsx"), "utf8");
const batchTableNodeSource = readFileSync(resolve(import.meta.dir, "../src/components/canvas/canvas-batch-table-node.tsx"), "utf8");
const nginxConfSource = readFileSync(resolve(import.meta.dir, "../../nginx.conf"), "utf8");

describe("canvas image & cache optimization contracts", () => {
    test("uses expanded concurrency and memory cache budget for canvas thumbnails", () => {
        expect(canvasImagePreparationStats().limit).toBe(8);
        expect(imageLoaderSource).toContain("MAX_CACHED_IMAGES = 160");
        expect(imageLoaderSource).toContain("MAX_CACHED_PIXELS = 96_000_000");
        expect(imageLoaderSource).toContain("MAX_SINGLE_CACHED_IMAGE_PIXELS = 24_000_000");
        expect(imageLoaderSource).toContain("IMAGE_CACHE_TTL_MS = 15 * 60_000");
        expect(imageLoaderSource).toContain("cached.expiresAt = Date.now() + IMAGE_CACHE_TTL_MS;");
    });

    test("session-caches ready platform-local display URLs while keeping thumbnail fallbacks short-lived", () => {
        expect(resourcesApiSource).toContain("THUMBNAIL_FALLBACK_CACHE_TTL_MS = 30_000");
        expect(resourcesApiSource).toContain("shouldSessionCacheLocalDisplayAccess");
        expect(resourcesApiSource).toContain("clearSessionLocalDisplayAccess()");
        expect(resourcesApiSource).toContain("removeSessionLocalDisplayAccess(scope, id, variant)");
    });

    test("requests thumbnail variant for batch stack previews and batch table cells", () => {
        expect(nodeMediaContentSource).toContain('useNodeResourceUrl(node, nearViewport, "thumbnail")');
        expect(batchTableNodeSource).toContain('<CachedResourceImage eager variant="thumbnail" src={node.metadata?.previewContent');
        expect(batchTableNodeSource).toContain('<CachedResourceImage eager variant="thumbnail" src={output.metadata?.previewContent');
    });

    test("exempts signed resource file routes from nginx server-level no-cache header", () => {
        expect(nginxConfSource).toContain("location ~ ^/api/(?:public/)?resources/[^/]+/file(?:/|$)");
    });
});
