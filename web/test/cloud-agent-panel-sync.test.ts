import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("真实工作区面板跨设备发现、接续与账号隔离", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/cloud-agent-panel-sync.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 30000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    // 上游 34 个用例 + 线上基线补充的 2 个刷新恢复用例。
    expect(output).toContain("36 pass");
    expect(output).toContain("0 fail");
}, 35000);
