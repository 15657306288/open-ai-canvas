import { create } from "zustand";
import { persist } from "zustand/middleware";

/** 自部署版使用电商导航。旧浏览器会话中的模式设置会迁回电商。 */
export type WorkspaceMode = "create" | "ecommerce" | "drama";

export const WORKSPACE_MODE_HOME: Record<WorkspaceMode, string> = { create: "/", ecommerce: "/shop", drama: "/drama" };

const VALID: WorkspaceMode[] = ["ecommerce"];

type Store = { mode: WorkspaceMode; setMode: (mode: WorkspaceMode) => void };

export const useWorkspaceModeStore = create<Store>()(
    persist(
        (set) => ({
            mode: "ecommerce",
            setMode: (mode) => set((state) => (VALID.includes(mode) && state.mode !== mode ? { mode } : state)),
        }),
        {
            name: "meiye:workspace_mode",
            merge: (persisted, current) => {
                const stored = (persisted || {}) as Partial<Store>;
                return { ...current, mode: VALID.includes(stored.mode as WorkspaceMode) ? (stored.mode as WorkspaceMode) : "ecommerce" };
            },
        },
    ),
);

/** 地址明确属于某个模式时返回该模式；共用页面（画布、资产等）返回 null，沿用当前模式。 */
export function modeFromPath(pathname: string): WorkspaceMode | null {
    if (pathname === "/" || pathname === "/shop" || pathname.startsWith("/shop/")) return "ecommerce";
    return null;
}
