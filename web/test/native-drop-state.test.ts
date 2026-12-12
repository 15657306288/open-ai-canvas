import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("native drop state recovers without consuming uploads", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/native-drop-state.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 20000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
}, 25000);
