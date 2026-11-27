import type { AIVideoTemplateSlot, HeatStage } from "@/types/ai-video-template";

/** 格式化播放量 / 点赞数（中文习惯与紧凑大数展示）。 */
export function formatCount(count: number | undefined | null): string {
    if (typeof count !== "number" || Number.isNaN(count) || count <= 0) return "0";
    if (count >= 100_000_000) return `${(count / 100_000_000).toFixed(1).replace(/\.0$/, "")} 亿`;
    if (count >= 10_000) return `${(count / 10_000).toFixed(1).replace(/\.0$/, "")} 万`;
    if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
    return String(count);
}

/** 格式化视频时长为 m:ss；未知时返回空串。 */
export function formatClipLength(durationMs: number | undefined | null): string {
    if (typeof durationMs !== "number" || !(durationMs > 0)) return "";
    const total = Math.round(durationMs / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function heatStageLabel(stage: HeatStage | string | undefined): string {
    if (stage === "rising") return "飙升中";
    if (stage === "peak") return "高热度";
    if (stage === "past" || stage === "cooling") return "经典热门";
    if (stage === "new") return "新上线";
    return "";
}

/** 解析 "9:16"、"16:9"、"1:1" 形式的比例，默认回退竖屏 9:16。 */
export function parseAspectRatio(value: string | undefined): number {
    const match = /^(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)$/.exec(value || "");
    if (!match) return 9 / 16;
    const ratio = Number(match[1]) / Number(match[2]);
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 9 / 16;
}

export function deriveSubject(categories?: string[], slots?: AIVideoTemplateSlot[]): "product" | "person" | "pet" | null {
    const cats = (categories || []).map((c) => c.toLowerCase());
    if (cats.some((c) => ["ecommerce", "beauty", "fashion", "food", "tech", "holiday"].includes(c))) {
        return "product";
    }
    if (cats.some((c) => c.includes("pet") || c.includes("animal") || c.includes("cat") || c.includes("dog"))) {
        return "pet";
    }
    if (slots && slots.length > 0) {
        const kinds = slots.map((s) => (s.kind || "").toLowerCase());
        if (kinds.some((k) => k.includes("product") || k.includes("item"))) return "product";
        if (kinds.some((k) => k.includes("pet") || k.includes("animal"))) return "pet";
        if (kinds.some((k) => k.includes("face") || k.includes("person") || k.includes("portrait") || k.includes("human"))) return "person";
    }
    return null;
}

const COMPETITOR_HOSTS = /(^|\.)viralremix\./i;
export function isCompetitorUrl(url: string | undefined | null): boolean {
    if (!url) return false;
    try {
        return COMPETITOR_HOSTS.test(new URL(url).hostname);
    } catch {
        return /viralremix/i.test(url);
    }
}

export function formatTemplateDate(value: string | undefined, now = Date.now()): string {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    const today = new Date(now).toISOString().slice(0, 10);
    const day = date.toISOString().slice(0, 10);
    const days = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
    if (days === 0) return "今天";
    if (days > 0 && days < 7) return `${days} 天前`;
    return new Intl.DateTimeFormat("zh-CN", {
        month: "short",
        day: "numeric",
        ...(date.getUTCFullYear() !== new Date(now).getUTCFullYear() ? { year: "numeric" } : {}),
        timeZone: "UTC",
    }).format(date);
}

export function sortTemplateClips<T extends { uploadDate?: string; plays: number }>(clips: T[], sort: "new" | "plays"): T[] {
    return [...clips].sort((a, b) => (sort === "plays" ? b.plays - a.plays : (Date.parse(b.uploadDate || "") || 0) - (Date.parse(a.uploadDate || "") || 0)));
}
