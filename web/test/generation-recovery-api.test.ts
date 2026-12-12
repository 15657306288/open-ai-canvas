import { afterAll, expect, spyOn, test } from "bun:test";
import { http } from "../src/services/api/request";
import { listGenerationTasks, type GenerationTask } from "../src/services/api/task-center";
import { listEcommerceProjects } from "../src/services/api/ecommerce";

const get = spyOn(http, "get");
afterAll(() => get.mockRestore());
const task = (id: number): GenerationTask => ({ id: String(id), type: "canvas_video", status: "running", prompt: "", attempts: 1, createdAt: "2026-11-26", updatedAt: "2026-11-26" });

test("真实任务 API 分页带游标及会话条件，恢复超过第一页的视频", async () => {
    const calls: unknown[] = [];
    get.mockImplementation(async (_path, options) => {
        calls.push(options?.params);
        return (calls.length === 1 ? Array.from({ length: 100 }, (_, i) => task(i)) : [task(100)]) as never;
    });
    const result = await listGenerationTasks(200, { conversationId: "conv", messageId: "message" });
    expect(result).toHaveLength(101);
    expect(calls[1]).toMatchObject({ cursor: "99", conversationId: "conv", messageId: "message", pageSize: 100 });
});

test("电商恢复完整查询，不把第101个活动项目当作删除", async () => {
    const calls: string[] = [];
    get.mockImplementation(async (path) => {
        calls.push(path);
        return { projects: calls.length === 1 ? Array.from({ length: 100 }, (_, i) => ({ id: String(i), revision: 1 })) : [{ id: "still-running", revision: 2 }], total: 101 } as never;
    });
    const result = await listEcommerceProjects();
    expect(result).toHaveLength(101);
    expect(result.at(-1)?.id).toBe("still-running");
    expect(calls).toEqual(["/ecommerce/projects?page=1&pageSize=100", "/ecommerce/projects?page=2&pageSize=100"]);
});
