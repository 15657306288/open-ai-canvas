export type TemplateCategory = {
    id: string;
    label: string;
};

/** 模板分类与后端 categories 字段对齐。 */
export const CATEGORIES: readonly TemplateCategory[] = [
    { id: "all", label: "全部" },
    { id: "ecommerce", label: "电商带货" },
    { id: "beauty", label: "美妆护肤" },
    { id: "fashion", label: "时尚穿搭" },
    { id: "food", label: "美食饮品" },
    { id: "tech", label: "数码科技" },
    { id: "creative", label: "创意特效" },
    { id: "lifestyle", label: "生活方式" },
    { id: "holiday", label: "节日营销" },
    { id: "portrait", label: "人物剧情" },
    { id: "pet", label: "萌宠趣味" },
    { id: "cinema", label: "影视大片" },
    { id: "anime", label: "国风国漫" },
];

export const ADMIN_CATEGORY_OPTIONS: readonly TemplateCategory[] = CATEGORIES.filter((item) => item.id !== "all");

export function categoryLabel(id: string | undefined): string {
    if (!id) return "";
    const clean = id.trim().toLowerCase().replace(/-trends$/, "");
    return CATEGORIES.find((category) => category.id === clean)?.label || id;
}

export function categoryPath(id: string) {
    return id === "all" ? "/ai-video-templates" : `/ai-video-templates/category/${encodeURIComponent(id)}`;
}
