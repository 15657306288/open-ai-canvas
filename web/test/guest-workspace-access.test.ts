import { describe, expect, test } from "bun:test";

import { isGuestWorkspacePath } from "../src/lib/guest-workspace";

describe("guest workspace route access", () => {
    test("allows only the public creation workspace routes", () => {
        expect(isGuestWorkspacePath("/")).toBe(true);
        expect(isGuestWorkspacePath("/create")).toBe(true);
        expect(isGuestWorkspacePath("/inspirations")).toBe(true);
        expect(isGuestWorkspacePath("/ai-video-templates")).toBe(true);
        expect(isGuestWorkspacePath("/ai-video-templates/perfume-reveal")).toBe(true);
        expect(isGuestWorkspacePath("/skills/guide/yingce-image-editing")).toBe(true);
        expect(isGuestWorkspacePath("/skills")).toBe(false);
        expect(isGuestWorkspacePath("/assets")).toBe(false);
        expect(isGuestWorkspacePath("/admin")).toBe(false);
        expect(isGuestWorkspacePath("/create/anything")).toBe(false);
    });
});
