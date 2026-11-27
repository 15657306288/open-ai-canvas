import skillSlugsRaw from "@/content/skill-pages/slugs.json";
import type { Skill } from "@/services/api/skills";

export type SkillPurpose = {
    promise: string;
    input: string;
    output: string;
    bestFor: string;
};

type PurposeSkill = Pick<Skill, "skillId" | "skillName" | "description" | "tag">;

const SKILL_SLUGS: Record<string, string> = skillSlugsRaw as Record<string, string>;

const SLUG_TO_SKILL_ID: Record<string, string> = Object.fromEntries(Object.entries(SKILL_SLUGS).map(([skillId, slug]) => [slug, skillId]));

/** 已在 public/skill-covers/ 中预置独立 WebP 封面的内置技能 ID 集合。 */
export const SKILL_COVER_IDS = new Set<string>([
    "14519800321292",
    "14811816960268",
    "14811816960524",
    "14811816960780",
    "14811816961036",
    "14811816961292",
    "14811816961804",
    "14811816962060",
    "14811816962316",
    "14811816962572",
    "14811816969484",
    "14811816969740",
    "14811816969996",
    "14811816970252",
    "14811816970508",
    "14811816980748",
    "14811816981004",
    "14811816981260",
    "14811816981516",
    "14811816981772",
    "14811816982028",
    "14811816982284",
    "14811816982540",
    "14811816982796",
    "14811816983052",
    "14811816983308",
    "14889292801804",
    "14889292802060",
    "14889899551756",
    "14889899552012",
    "15215320902412",
    "15434297644556",
    "15507072002828",
    "16000000000073",
    "16000000000074",
    "16000000000075",
    "16000000000076",
    "16000000000077",
    "16000000000078",
    "16000000000079",
    "16000000000080",
    "16000000000081",
    "16000000000082",
    "16000000000083",
    "16000000000084",
    "16000000000085",
    "16000000000086",
    "16000000000087",
    "16000000000088",
    "16000000000089",
    "16000000000090",
    "16000000000091",
    "16000000000092",
    "16000000000093",
    "16000000000094",
    "16000000000095",
    "16000000000096",
    "16000000000097",
    "16000000000098",
    "16000000000099",
    "16000000000100",
    "16000000000101",
    "16000000000102",
    "16000000000103",
    "16000000000104",
    "16000000000105",
    "16000000000107",
    "58e7f79d197635e5b2d76201789ead5e",
    "700e092e1705a74c2c2c5b541f82dee8",
    "80c6af8a7c3ecc2d0ce330480de3b40e",
    "doubao-audio-prompt",
    "yingce-image-annotation",
    "yingce-image-editing",
    "yingce-image-layer-split",
    "yingce-short-drama-workflow",
    "yingshi-drama-workshop",
]);

/** 已在 public/skill-previews/ 中预置动效预览视频的技能 ID 集合。 */
export const SKILL_PREVIEW_VIDEO_IDS = new Set<string>([
    "14811816970252",
    "14811816970508",
    "14811816981772",
    "14889899552012",
    "doubao-audio-prompt",
    "yingce-short-drama-workflow",
    "yingshi-drama-workshop",
]);

/** 社区/自定义技能没有独立封面时，按分类从预置高颜值 WebP 封面池里确定性分配。 */
const CATEGORY_CURATED_COVER_IDS: Record<string, readonly string[]> = {
    drama: [
        "yingce-short-drama-workflow",
        "yingshi-drama-workshop",
        "14811816970508",
        "14811816983308",
        "16000000000076",
        "16000000000077",
        "16000000000081",
        "16000000000094",
    ],
    ecommerce: [
        "14811816961036",
        "14811816960780",
        "14811816962060",
        "14811816962316",
        "14811816962572",
        "16000000000105",
        "700e092e1705a74c2c2c5b541f82dee8",
    ],
    creative: [
        "14811816981772",
        "14811816981004",
        "14811816982540",
        "14811816982284",
        "16000000000089",
        "16000000000096",
        "yingce-image-editing",
    ],
    social: [
        "14811816960268",
        "14889292802060",
        "14811816981260",
        "14811816961804",
        "14811816980748",
        "16000000000104",
    ],
    others: [
        "16000000000091",
        "16000000000099",
        "16000000000103",
        "16000000000107",
        "doubao-audio-prompt",
        "yingce-image-layer-split",
    ],
};

function hashString(value: string) {
    let acc = 7;
    for (let i = 0; i < value.length; i += 1) {
        acc = (acc * 31 + value.charCodeAt(i)) >>> 0;
    }
    return acc;
}

export type SkillCoverSources = {
    primary: string;
    fallback: string;
    svgFallback: string;
};

/**
 * 解析技能封面三级回退链：
 * 1. /skill-covers/<skillId>-sm.webp (或详情高清 .webp)
 * 2. /skill-covers/<skillId>.webp (或分类精选 WebP)
 * 3. /skill-covers/fallback-<tag>.svg
 */
export function resolveSkillCoverSources(skillId: string, tag = "others", size: "sm" | "full" = "sm"): SkillCoverSources {
    const normalizedTag = tag in CATEGORY_CURATED_COVER_IDS ? tag : "others";
    const svgFallback = `/skill-covers/fallback-${normalizedTag}.svg`;
    const suffix = size === "sm" ? "-sm.webp" : ".webp";

    if (SKILL_COVER_IDS.has(skillId)) {
        return {
            primary: `/skill-covers/${skillId}${suffix}`,
            fallback: `/skill-covers/${skillId}.webp`,
            svgFallback,
        };
    }

    const pool = CATEGORY_CURATED_COVER_IDS[normalizedTag] ?? CATEGORY_CURATED_COVER_IDS.others;
    const pickedId = pool[hashString(skillId) % pool.length];
    return {
        primary: `/skill-covers/${pickedId}${suffix}`,
        fallback: `/skill-covers/${pickedId}.webp`,
        svgFallback,
    };
}

/** 为技能列表分配不重复优先的封面，避免相邻卡片撞图。 */
export function buildPageSkillCovers(skills: Pick<Skill, "skillId" | "tag">[]): Map<string, SkillCoverSources> {
    const used = new Set<string>();
    const map = new Map<string, SkillCoverSources>();

    for (const skill of skills) {
        if (SKILL_COVER_IDS.has(skill.skillId)) {
            const sources = resolveSkillCoverSources(skill.skillId, skill.tag, "sm");
            used.add(sources.primary);
            map.set(skill.skillId, sources);
        }
    }

    for (const skill of skills) {
        if (map.has(skill.skillId)) continue;
        const normalizedTag = skill.tag in CATEGORY_CURATED_COVER_IDS ? skill.tag : "others";
        const pool = CATEGORY_CURATED_COVER_IDS[normalizedTag] ?? CATEGORY_CURATED_COVER_IDS.others;
        const offset = hashString(skill.skillId) % pool.length;
        const ordered = [...pool.slice(offset), ...pool.slice(0, offset)];
        const picked = ordered.find((id) => !used.has(`/skill-covers/${id}-sm.webp`)) ?? ordered[0];
        const primary = `/skill-covers/${picked}-sm.webp`;
        used.add(primary);
        map.set(skill.skillId, {
            primary,
            fallback: `/skill-covers/${picked}.webp`,
            svgFallback: `/skill-covers/fallback-${normalizedTag}.svg`,
        });
    }

    return map;
}

export function skillPreviewVideoUrl(skillId: string): string | undefined {
    return SKILL_PREVIEW_VIDEO_IDS.has(skillId) ? `/skill-previews/${skillId}.mp4` : undefined;
}

export function skillGuideSlug(skillId: string): string | undefined {
    return SKILL_SLUGS[skillId];
}

export function skillIdForGuideSlug(slug: string): string | undefined {
    return SLUG_TO_SKILL_ID[slug];
}

export function allSkillGuideEntries(): Array<{ skillId: string; slug: string }> {
    return Object.entries(SKILL_SLUGS).map(([skillId, slug]) => ({ skillId, slug }));
}

const PURPOSE_BY_ID: Record<string, SkillPurpose> = {
    "yingce-short-drama-workflow": {
        promise: "把小说或故事大纲拆解成剧本、角色定妆、分镜图与多段视频片段。",
        input: "小说章节或故事梗概",
        output: "剧本 + 角色卡 + 分镜视频",
        bestFor: "短剧改编与连载制作",
    },
    "yingshi-drama-workshop": {
        promise: "按专业影视剧作流程输出结构化剧本、人物小传与场景分镜方案。",
        input: "题材方向或故事大纲",
        output: "剧作大纲 + 分场剧本",
        bestFor: "影视短片与系列剧作",
    },
    "doubao-audio-prompt": {
        promise: "编写符合声学表现力的配音与音效提示词，精准控制语气停顿与情绪层次。",
        input: "台词文本与情绪要求",
        output: "配音/音效结构化提示词",
        bestFor: "角色配音与音频氛围设计",
    },
    "yingce-image-layer-split": {
        promise: "把成图拆分为前景、主体、背景等可编辑图层提示与重绘方案。",
        input: "参考图片或画面构想",
        output: "分层拆解与重绘指引",
        bestFor: "电商海报与视觉精修",
    },
    "yingce-image-annotation": {
        promise: "通过局部圈注与坐标化指令，精准修改画面细节而不破坏整体光影。",
        input: "原图与局部改动说明",
        output: "精准局部编辑指令",
        bestFor: "画面修瑕与局部换物",
    },
    "yingce-image-editing": {
        promise: "覆盖换景、调光、换装与质感升级的图像精修工作流。",
        input: "原始图片与修图目标",
        output: "修图步骤与生图提示词",
        bestFor: "商业出图与二次创作",
    },
    "14889899552012": {
        promise: "把抽象情绪拆成眉眼、嘴角与视线微动作，让特写镜头自然生动。",
        input: "角色情绪与剧情处境",
        output: "微表情动作表 + 特写提示词",
        bestFor: "近景表演与情绪张力镜头",
    },
    "14811816981772": {
        promise: "由单张产品或概念图延展成电影级商业广告分镜与动态视频方案。",
        input: "单张主体图或品牌诉求",
        output: "广告分镜 + 动态镜头提示词",
        bestFor: "商业广告片与新品首发",
    },
    "14811816970252": {
        promise: "打通剧本、资产表、关键帧与视频生成的一体化制作链路。",
        input: "创意点子或故事文本",
        output: "资产表 + 完整视频脚本",
        bestFor: "单人高效成片",
    },
    "14811816970508": {
        promise: "规划具备叙事张力、机位衔接与景别节奏的导演级短片分镜墙。",
        input: "故事梗概或场景脚本",
        output: "分镜墙与机位调度清单",
        bestFor: "叙事短片与视觉预演",
    },
    "community-episodic-blueprint-v1": {
        promise: "规划多集剧集主线、每集反转节点与强留存尾钩。",
        input: "剧集核心设定",
        output: "分集蓝图与悬念节奏表",
        bestFor: "连续剧集筹备",
    },
    "community-continuity-shot-design-v1": {
        promise: "围绕轴线、景别与动势连贯性设计多镜头衔接方案。",
        input: "单场剧情与角色动线",
        output: "连贯分镜与转场提示词",
        bestFor: "动作戏与连续叙事",
    },
    "studio-dynamic-character-bible-v1": {
        promise: "沉淀外貌、服装、神态与台词口癖统一的角色圣经。",
        input: "角色关键词与定位",
        output: "多视角角色设定圣经",
        bestFor: "跨镜头角色一致性",
    },
};

const FALLBACK_BY_TAG: Record<string, SkillPurpose> = {
    drama: {
        promise: "梳理剧情冲突、角色设定与镜头语言，快速产出可拍摄分镜与视频提示词。",
        input: "故事想法或剧本片段",
        output: "剧本分镜 + 镜头提示词",
        bestFor: "短剧与叙事短片创作",
    },
    ecommerce: {
        promise: "围绕商品卖点与转化节奏，生成吸睛脚本、商拍画面与带货短视频方案。",
        input: "商品图片或核心卖点",
        output: "商拍方案 + 带货视频脚本",
        bestFor: "电商种草与商业投放",
    },
    creative: {
        promise: "拓展风格化视觉概念、构图美学与动态特效，打造高辨识度创意作品。",
        input: "主题关键词或参考图",
        output: "视觉概念 + 风格化提示词",
        bestFor: "创意视觉与艺术实验",
    },
    social: {
        promise: "结合社媒传播节奏与黄金前 3 秒钩子，批量打造高互动图文和短视频。",
        input: "选题方向或账号定位",
        output: "爆款脚本 + 社媒内容包",
        bestFor: "自媒体运营与社媒增长",
    },
    others: {
        promise: "提供结构化 AI 工作流与提示词方法论，加速从灵感到成品的落地效率。",
        input: "目标需求与参考素材",
        output: "结构化方案与可执行指令",
        bestFor: "通用创作与提效协作",
    },
};

export function describeSkill(skill: PurposeSkill): SkillPurpose {
    const direct = PURPOSE_BY_ID[skill.skillId];
    if (direct) return direct;

    const text = `${skill.skillName} ${skill.description}`.toLowerCase();
    if (/字幕|转写|剪辑|静音|渲染|质检|修复|配音|音频|audio/.test(text)) {
        return {
            promise: "把后期剪辑、节奏控制与声音质感拆解为可执行步骤。",
            input: "成片素材或音频需求",
            output: "剪辑节奏与音画精修方案",
            bestFor: "后期精修与成片质检",
        };
    }
    if (/分镜|镜头|机位|拉片|storyboard|shot/.test(text)) {
        return {
            promise: "按景别、运镜与时间节奏拆解镜头表，直接对接画布生成。",
            input: "场次脚本或画面设想",
            output: "结构化分镜表与镜头提示词",
            bestFor: "分镜设计与导演预演",
        };
    }
    if (/角色|人物|人像|微表情|oc|ip|character/.test(text)) {
        return {
            promise: "锁定人物外观特征与神态表演细节，保持多镜头一致性。",
            input: "角色设定或参考人像",
            output: "角色定妆卡与神态描述词",
            bestFor: "角色塑造与形象统一",
        };
    }
    if (/剧本|故事|叙事|大纲|对白|喜剧|相声|脱口秀|script|story/.test(text)) {
        return {
            promise: "构建紧凑情节、反转结构与鲜活对白，快速完成剧本打磨。",
            input: "核心脑洞或题材方向",
            output: "分幕大纲与可拍摄剧本",
            bestFor: "剧本写作与故事开发",
        };
    }
    if (/电商|带货|商品|珠宝|穿搭|试穿|模特|广告|文案|营销|ecommerce|tiktok/.test(text)) {
        return {
            promise: "突出产品核心卖点与消费转化钩子，生成高点击视觉与广告脚本。",
            input: "商品资料或目标人群",
            output: "高转化商拍/带货视频方案",
            bestFor: "电商内容与品牌广告",
        };
    }
    if (/生图|构图|图生|特效|风格|视觉|上色|海报|image|video|vfx/.test(text)) {
        return {
            promise: "精准控制画面构图、光影材质与风格一致性，提升出图出片品质。",
            input: "参考素材或视觉方向",
            output: "高质量画面与动态提示词",
            bestFor: "视觉创作与风格探索",
        };
    }

    return FALLBACK_BY_TAG[skill.tag] ?? FALLBACK_BY_TAG.others;
}
