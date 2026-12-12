import { afterEach, expect, mock, test } from "bun:test";
import { Window } from "happy-dom";
import { act, type ReactNode } from "react";

const dom = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window: dom, document: dom.document, navigator: dom.navigator, IS_REACT_ACT_ENVIRONMENT: true });
type Confirmation = { title: string; content: string; onOk: () => Promise<void>; afterClose: () => void };
let confirmation: Confirmation | undefined;
const errors: string[] = [];
mock.module("antd", () => ({
    App: {
        useApp: () => ({
            modal: {
                confirm: (options: Confirmation) => {
                    confirmation = options;
                },
            },
            message: { error: (text: string) => errors.push(text), success() {} },
        }),
    },
    Button: ({ children, disabled, loading, onClick }: { children: ReactNode; disabled?: boolean; loading?: boolean; onClick: () => void }) => (
        <button disabled={disabled || loading} onClick={onClick}>
            {children}
        </button>
    ),
    Dropdown: ({ children }: { children: ReactNode }) => children,
}));
mock.module("../../src/pages/shop/script/script-spec", () => ({ ScriptPop: ({ children }: { children: (close: () => void) => ReactNode }) => children(() => {}) }));
mock.module("../../src/components/ui/base/buttons/icon-button", () => ({ IconButton: () => null }));
mock.module("../../src/stores/use-user-store", () => ({ useUserStore: () => "test-user" }));
mock.module("../../src/services/api/video-replication", () => ({ listVideoReplicationProjects: async () => [] }));
mock.module("../../src/services/api/resources", () => ({ resourceFileUrl: (id: string) => id }));
const { createRoot } = await import("react-dom/client");
const { ScriptDrafts } = await import("../../src/pages/shop/script/script-drafts");
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
async function setup(onDelete: (id: string) => Promise<void>, options: { busy?: boolean; count?: number; refetchError?: boolean } = {}) {
    confirmation = undefined;
    errors.length = 0;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const ids = Array.from({ length: options.count ?? 3 }, (_, index) => `draft-${index}`);
    const refetch = mock(async () => ({ isError: options.refetchError ?? false }));
    const drafts = { data: ids.map((id) => ({ id, title: id, stage: "未开始", updatedAt: "2026-11-26" })), refetch, isError: false, isPending: false } as unknown as Parameters<typeof ScriptDrafts>[0]["drafts"];
    await act(async () => root.render(<ScriptDrafts drafts={drafts} current="draft-0" busy={options.busy ?? false} onOpen={async () => true} onDelete={onDelete} />));
    return { ids, refetch, button: Array.from(host.querySelectorAll("button")).find((button) => button.textContent === "全部删除") };
}
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
});

test("确认前和取消后不删除，确认后逐项删除全部草稿并刷新", async () => {
    const deleted: string[] = [];
    const { ids, button, refetch } = await setup(async (id) => {
        deleted.push(id);
    });
    await act(async () => button!.click());
    expect(confirmation!.title).toContain("3 个草稿");
    expect(confirmation!.content).toContain("包括搜索未显示的草稿");
    expect(deleted).toEqual([]);
    confirmation!.afterClose();
    expect(deleted).toEqual([]);
    await act(async () => button!.click());
    await act(async () => confirmation!.onOk());
    expect(deleted).toEqual(ids);
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([]);
});
test("单项失败后继续删除，其余成功数量和原因准确", async () => {
    const attempted: string[] = [];
    const { button, refetch } = await setup(async (id) => {
        attempted.push(id);
        if (id === "draft-1") throw new Error("正在生成中");
    });
    await act(async () => button!.click());
    await act(async () => confirmation!.onOk());
    expect(attempted).toEqual(["draft-0", "draft-1", "draft-2"]);
    expect(errors[0]).toContain("1 个草稿未删除：正在生成中");
    expect(errors[0]).toContain("其余 2 个已删除");
    expect(refetch).toHaveBeenCalledTimes(1);
});
test("重复点击只打开一个确认，删除期间禁止重复操作", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
        release = resolve;
    });
    const { button } = await setup(async () => pending);
    await act(async () => button!.click());
    const first = confirmation;
    await act(async () => button!.click());
    expect(confirmation).toBe(first);
    let deletion!: Promise<void>;
    await act(async () => {
        deletion = confirmation!.onOk();
    });
    expect(button!.disabled).toBe(true);
    expect(Array.from(host.querySelectorAll<HTMLButtonElement>(".ss-draft-open")).every((item) => item.disabled)).toBe(true);
    await act(async () => {
        release();
        await deletion;
    });
});
test("空列表不显示入口，忙碌时禁止删除", async () => {
    const { button } = await setup(async () => {}, { count: 0 });
    expect(button).toBeUndefined();
});
test("忙碌时禁止删除", async () => {
    const { button } = await setup(async () => {}, { busy: true });
    expect(button!.disabled).toBe(true);
});
test("刷新失败明确提示重新获取", async () => {
    const { button } = await setup(async () => {}, { refetchError: true });
    await act(async () => button!.click());
    await act(async () => confirmation!.onOk());
    expect(errors[0]).toContain("草稿列表刷新失败");
});
