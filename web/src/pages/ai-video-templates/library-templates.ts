import type { AIVideoTemplateCard } from "@/types/ai-video-template";

export function libraryTemplates(items: AIVideoTemplateCard[], trending: AIVideoTemplateCard[], excludeTrending: boolean) {
    if (!excludeTrending) return items;
    const featured = new Set(trending.map((item) => item.slug));
    const filtered = items.filter((item) => !featured.has(item.slug));
    // 如果总模板数较少，全部排除会导致列表区空白，此时保留完整列表。
    return filtered.length > 0 ? filtered : items;
}
