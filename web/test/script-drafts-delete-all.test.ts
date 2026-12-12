import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("草稿全部删除交互", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/script-drafts-delete-all.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 30000 });
    expect(result.exitCode, new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr)).toBe(0);
}, 35000);
