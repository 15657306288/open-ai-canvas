export const SKILL_CANVAS_HANDOFF_STORAGE_KEY = "yingce:skill-canvas-handoff";

export type SkillCanvasHandoff = {
    id: string;
    skillId: string;
    skillName: string;
    prompt: string;
    createdAt: number;
};

function handoffID() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildSkillCanvasPrompt(skillName: string, intent: string) {
    return `@${skillName}\n\n使用「${skillName}」这个技能处理以下创作需求：\n${intent}\n\n请先读取这个技能的 SKILL.md，再把结果整理成能继续在画布中制作的工作流。`;
}

export function saveSkillCanvasHandoff(input: Pick<SkillCanvasHandoff, "skillId" | "skillName" | "prompt">): SkillCanvasHandoff | null {
    if (typeof window === "undefined") return null;
    const handoff: SkillCanvasHandoff = {
        ...input,
        id: handoffID(),
        createdAt: Date.now(),
    };
    try {
        window.sessionStorage.setItem(SKILL_CANVAS_HANDOFF_STORAGE_KEY, JSON.stringify(handoff));
        return handoff;
    } catch {
        return null;
    }
}

export function readSkillCanvasHandoff(id?: string): SkillCanvasHandoff | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.sessionStorage.getItem(SKILL_CANVAS_HANDOFF_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<SkillCanvasHandoff>;
        if (!parsed.id || !parsed.skillId || !parsed.prompt) return null;
        if (id && parsed.id !== id) return null;
        return {
            id: parsed.id,
            skillId: parsed.skillId,
            skillName: parsed.skillName || "",
            prompt: parsed.prompt,
            createdAt: typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
        };
    } catch {
        return null;
    }
}

export function consumeSkillCanvasHandoff(id?: string): SkillCanvasHandoff | null {
    const handoff = readSkillCanvasHandoff(id);
    if (!handoff || typeof window === "undefined") return null;
    try {
        window.sessionStorage.removeItem(SKILL_CANVAS_HANDOFF_STORAGE_KEY);
    } catch {
        // 忽略清理异常。
    }
    return handoff;
}
