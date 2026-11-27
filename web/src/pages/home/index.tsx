import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type FocusEvent, type ReactNode, type SetStateAction } from "react";
import { App, Button, Modal, Popover } from "antd";
import {
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    ChevronDown,
    Clapperboard,
    FileText,
    Film,
    Heart,
    Image as ImageIcon,
    Images,
    LibraryBig,
    MessageSquareText,
    Music2,
    PanelsTopLeft,
    PenTool,
    Plus,
    Search,
    ShoppingBag,
    SlidersHorizontal,
    Sparkles,
    Video,
    WandSparkles,
    X,
    type LucideIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router";

import { ModelPicker } from "@/components/model-picker";
import { CanvasResourceMentionTextarea } from "@/components/canvas/canvas-resource-mention-textarea";
import { modelCapabilityConfigFor, videoDurationOptions, type ImageCapabilityConfig, type VideoCapabilityConfig } from "@/lib/model-capabilities";
import { loadCanvasProjectPage } from "@/lib/workspace-route-modules";
import { trackSiteTrafficAction } from "@/services/site-traffic";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { useAssetStore } from "@/stores/use-asset-store";
import { canvasDraftNavigationState, useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";
import { creationAudioAsset, creationImageAsset, creationVideoAsset } from "@/pages/create/creation-assets";
import type { CreationMode } from "@/pages/create/creation-types";
import {
    countHomeAttachments,
    HOME_ATTACHMENT_ACCEPT,
    HOME_ATTACHMENT_KINDS,
    homeAttachmentKey,
    homeAttachmentKind,
    homeMentionReferences,
    relabelHomeMentions,
    type HomeAttachmentKind,
} from "./home-mentions";
import { HOME_SHOWCASE_CATEGORIES, HOME_SHOWCASE_ITEMS, type HomeShowcaseCategory, type HomeShowcaseItem } from "./home-showcase-data";
import "./home-liblib.css";

const FAVORITES_STORAGE_KEY = "yingce:home-showcase-favorites-v1";

type HomeToolCard = {
    id: string;
    title: string;
    badge?: string;
    description: string;
    icon: LucideIcon;
    destination: string;
    feature?: "ecommerceEnabled" | "shortDramaEnabled" | "imageWorkbenchEnabled" | "videoWorkbenchEnabled";
};

const HOME_TOOLS: readonly HomeToolCard[] = [
    { id: "templates", title: "AI 视频模板", badge: "热门", description: "挑选爆款参考视频，上传照片或商品图一键生成同款。", icon: Film, destination: "/ai-video-templates" },
    { id: "create", title: "快速创作", badge: "常用", description: "多模型文生图、图生视频与智能对话，一站式直出成片。", icon: PenTool, destination: "/create" },
    { id: "ecommerce", title: "电商图文与复刻", badge: "推荐", description: "主图、无痕长详情页参考复刻与爆款电商视频全流程复刻。", icon: ShoppingBag, destination: "/ecommerce", feature: "ecommerceEnabled" },
    { id: "skills", title: "专业技能库", badge: "82+", description: "导演分镜、角色设定、商业脚本与视觉工作流技能一键调用。", icon: LibraryBig, destination: "/skills" },
    { id: "projects", title: "短剧制作台", description: "按集拆解剧本与分镜，统一角色设定、声线与 3D 预演机位。", icon: Clapperboard, destination: "/projects", feature: "shortDramaEnabled" },
    { id: "toolbox-image", title: "图片工作台", description: "局部重绘、智能扩图、背景替换与高清精修工具箱。", icon: ImageIcon, destination: "/toolbox/image", feature: "imageWorkbenchEnabled" },
    { id: "toolbox-video", title: "视频工作台", description: "专业图生视频、首尾帧控制与多参考视频参数工作台。", icon: Video, destination: "/toolbox/video", feature: "videoWorkbenchEnabled" },
    { id: "assets", title: "我的素材库", description: "集中管理上传参考图、生成成片与团队共享视觉资产。", icon: Images, destination: "/assets" },
];

const AGENT_STARTERS = [
    {
        label: "高定产品广告",
        hint: "视频大片",
        cover: "/ai-video-templates/refvid/perfume-reveal.jpg",
        mode: "video" as CreationMode,
        prompt: "暖金色逆光摄影棚，雾气轻盈散开，镜头缓缓推进展现瓶身晶莹质感与细节纹理，电影级光影。",
    },
    {
        label: "都市时尚街拍",
        hint: "穿搭分镜",
        cover: "/ai-video-templates/refvid/fashion-lookbook-walk.jpg",
        mode: "video" as CreationMode,
        prompt: "午后柔光城市街景，自然步伐跟拍，展现服装廓形、垂坠质感与自然光影层次。",
    },
    {
        label: "裸眼 3D 创意",
        hint: "视觉海报",
        cover: "/ai-video-templates/refvid/product-3d-billboard.jpg",
        mode: "image" as CreationMode,
        prompt: "繁华都市转角曲面 LED 裸眼 3D 大屏，立体主体跃出屏幕，精致光影反射与干净构图。",
    },
] as const;

const HERO_SLIDES = [
    {
        id: "templates",
        themeClass: "is-templates",
        eyebrow: "AI 视频模板广场",
        title: "选一条爆款参考视频，传图一键做同款",
        description: "内置精选电商、美妆、穿搭、食饮与创意特效模板，自动匹配可用视频模型，轻松产出高质感短视频。",
        cta: "逛 AI 视频模板",
        destination: "/ai-video-templates",
        previews: [
            { cover: "/ai-video-templates/refvid/product-3d-billboard.jpg", video: "/ai-video-templates/refvid/product-3d-billboard.mp4" },
            { cover: "/ai-video-templates/refvid/perfume-reveal.jpg", video: "/ai-video-templates/refvid/perfume-reveal.mp4" },
            { cover: "/ai-video-templates/refvid/product-bullet-time.jpg", video: "/ai-video-templates/refvid/product-bullet-time.mp4" },
        ],
    },
    {
        id: "ecommerce",
        themeClass: "is-ecommerce",
        eyebrow: "电商图文 × 视频复刻",
        title: "视觉参考严格隔离，长图无缝拼接直出",
        description: "商品图锁身份、参考图定构图与色板，支持逐屏细节策划、无痕接缝合成，以及爆款商品视频全流程复刻。",
        cta: "进入电商工作台",
        destination: "/ecommerce",
        previews: [
            { cover: "/ai-video-templates/refvid/handbag-street-style.jpg", video: "/ai-video-templates/refvid/handbag-street-style.mp4" },
            { cover: "/ai-video-templates/refvid/lipstick-swatch.jpg", video: "/ai-video-templates/refvid/lipstick-swatch.mp4" },
            { cover: "/ai-video-templates/refvid/iced-drink-frost.jpg", video: "/ai-video-templates/refvid/iced-drink-frost.mp4" },
        ],
    },
    {
        id: "skills",
        themeClass: "is-skills",
        eyebrow: "专业技能库 × 自由画布",
        title: "82+ 导演与商业创作技能，一点即入画布",
        description: "从剧本分镜、角色一致性设定到商业广告创意，选中技能输入想法即可直接拉起画布协同生成。",
        cta: "探索技能库",
        destination: "/skills",
        previews: [
            { cover: "/ai-video-templates/edits/skincare-texture-story.jpg", video: "/ai-video-templates/edits/skincare-texture-story.mp4" },
            { cover: "/ai-video-templates/edits/fashion-city-story.jpg", video: "/ai-video-templates/edits/fashion-city-story.mp4" },
            { cover: "/ai-video-templates/edits/coffee-morning-story.jpg", video: "/ai-video-templates/edits/coffee-morning-story.mp4" },
        ],
    },
] as const;

const HOME_FAQS = [
    {
        q: "自由画布和快速创作有什么区别？",
        a: "快速创作适合单次直出图片、视频或对话灵感；自由画布适合把剧本文字、多张参考图、分镜与成片连线组织在同一空间，方便对比多版本与持续迭代。",
    },
    {
        q: "AI 视频模板怎么快速生成同款视频？",
        a: "进入「AI 视频模板」挑选喜欢的参考案例，上传你的产品图或人物图，选择主体替换或场景融合模式即可一键提交任务；生成完成后可直接在页面对比播放并保存到素材库。",
    },
    {
        q: "技能库里的技能如何在创作中使用？",
        a: "在技能库浏览并点击任意技能的「使用」按钮，顶部输入你的创作想法即可自动带入新建画布；你也可以把常用技能加入「我的技能」，在创作和画布助手中随时用 @ 调用。",
    },
    {
        q: "电商图文参考复刻会照抄别人的品牌和文案吗？",
        a: "不会。系统严格区分「商品图（锁定商品真实外观、颜色与 Logo）」和「参考图（借鉴构图、配色、光影与版式层级）」，不会移植竞品标识或未核实参数，并支持多屏详情长图无痕拼接导出。",
    },
    {
        q: "生成的图片、视频与参考素材会保存在哪里？",
        a: "所有生成结果与上传素材都会自动归档在「我的素材库」与「创作历史」中，支持随时回看、二次编辑、继续生成或导入自由画布。",
    },
] as const;

type HomeGenerationSettings = {
    size?: string;
    quality?: string;
    count?: string;
    ratio?: string;
    resolution?: string;
    seconds?: string;
};

function readFavoriteIds(): string[] {
    try {
        const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
        return [];
    }
}

function useReducedMotionPreference(): boolean {
    const [reducedMotion, setReducedMotion] = useState(() => (typeof window === "undefined" ? false : window.matchMedia("(prefers-reduced-motion: reduce)").matches));
    useEffect(() => {
        const media = window.matchMedia("(prefers-reduced-motion: reduce)");
        const onChange = () => setReducedMotion(media.matches);
        onChange();
        media.addEventListener("change", onChange);
        return () => media.removeEventListener("change", onChange);
    }, []);
    return reducedMotion;
}

export default function HomePage() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const scrollRef = useRef<HTMLElement>(null);
    const brandName = useAppearanceStore((state) => state.appearance.brandName || "小影");
    const user = useUserStore((state) => state.user);
    const features = useUserStore((state) => state.features);
    const addAsset = useAssetStore((state) => state.addAsset);
    const canvasProjects = useCanvasStore((state) => state.projects);
    const reducedMotion = useReducedMotionPreference();

    const [activeCategory, setActiveCategory] = useState<HomeShowcaseCategory>("全部");
    const [searchQuery, setSearchQuery] = useState("");
    const [favoritesOnly, setFavoritesOnly] = useState(false);
    const [favoriteIds, setFavoriteIds] = useState<string[]>(() => (typeof window === "undefined" ? [] : readFavoriteIds()));
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [previewItem, setPreviewItem] = useState<HomeShowcaseItem | null>(null);
    const creatingCanvasRef = useRef(false);

    const visibleTools = useMemo(
        () => HOME_TOOLS.filter((tool) => !tool.feature || features[tool.feature] !== false),
        [features],
    );

    const toggleFavorite = useCallback((id: string) => {
        setFavoriteIds((current) => {
            const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
            try {
                window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
            } catch {
                // ignore quota errors
            }
            return next;
        });
    }, []);

    const filteredShows = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        return HOME_SHOWCASE_ITEMS.filter((item) => !favoritesOnly || favoriteIds.includes(item.id))
            .filter((item) => activeCategory === "全部" || item.categories.includes(activeCategory))
            .filter((item) => !query || `${item.title} ${item.description} ${item.author} ${item.categories.join(" ")}`.toLowerCase().includes(query));
    }, [activeCategory, favoriteIds, favoritesOnly, searchQuery]);

    const preloadCanvas = useCallback(() => {
        void loadCanvasProjectPage().catch(() => undefined);
    }, []);

    const createFreeCanvas = useCallback(() => {
        if (!user) {
            navigate(`/login?next=${encodeURIComponent("/canvas?mode=new")}`);
            return;
        }
        if (creatingCanvasRef.current) return;
        creatingCanvasRef.current = true;
        trackSiteTrafficAction("new_canvas");
        const id = useCanvasStore.getState().createDraftProject(`自由画布 ${canvasProjects.length + 1}`);
        preloadCanvas();
        navigate(`/canvas/${id}`, { state: canvasDraftNavigationState(id) });
        window.setTimeout(() => {
            creatingCanvasRef.current = false;
        }, 600);
    }, [canvasProjects.length, navigate, preloadCanvas, user]);

    const handleAgentPrompt = useCallback(
        async (prompt: string, files: File[], mode: CreationMode, settings?: HomeGenerationSettings) => {
            const params = new URLSearchParams({ mode });
            if (prompt.trim()) params.set("prompt", prompt.trim());
            if (mode === "video" && settings) {
                if (settings.ratio) params.set("ratio", settings.ratio);
                if (settings.resolution) params.set("resolution", settings.resolution);
                if (settings.seconds) params.set("seconds", settings.seconds);
            }
            if (mode === "image" && settings) {
                if (settings.size) params.set("size", settings.size);
                if (settings.quality) params.set("quality", settings.quality);
                if (settings.count) params.set("count", settings.count);
            }
            if (!user && files.length) {
                message.info("登录后可自动带上参考附件，当前已保留你的提示词。");
            }
            if (user && files.length) {
                message.open({ key: "home-agent-upload", type: "loading", content: `正在上传 ${files.length} 个参考附件…`, duration: 0 });
                const mediaFiles = files.filter((file) => homeAttachmentKind(file) !== "file");
                const settled = await Promise.allSettled(mediaFiles.map(async (file) => addAsset(await homeAttachmentAsset(file))));
                const assetIds = settled.flatMap((entry) => (entry.status === "fulfilled" ? [entry.value] : []));
                if (assetIds.length) params.set("assetIds", assetIds.join(","));
                const failed = mediaFiles.length - assetIds.length;
                message.destroy("home-agent-upload");
                if (failed > 0) message.warning(`有 ${failed} 个附件上传失败，其余内容已带入创作页。`);
            }
            navigate(`/create?${params.toString()}`);
        },
        [addAsset, message, navigate, user],
    );

    return (
        <main ref={scrollRef} className="yc-home-scroll" onScroll={(event) => setShowScrollTop(event.currentTarget.scrollTop > 560)}>
            <div className="yc-home-content">
                <section className="ll-home-creation" aria-labelledby="ll-home-creation-title">
                    <div className="ll-home-intro-head">
                        <div>
                            <h1 id="ll-home-creation-title" className="ll-home-creation-heading">
                                {brandName} · 一站式多模型视觉与视频创作空间
                            </h1>
                            <p className="ll-home-creation-intro">自由画布编排、爆款 AI 视频模板、专业技能库与电商图文/视频复刻，全流程高效交付。</p>
                        </div>
                        <div className="ll-home-intro-pills">
                            <Link className="ll-home-intro-pill" to="/ai-video-templates">
                                <Film aria-hidden />
                                <span>AI 视频模板</span>
                            </Link>
                            <Link className="ll-home-intro-pill" to="/skills">
                                <WandSparkles aria-hidden />
                                <span>探索技能库</span>
                            </Link>
                            <Link className="ll-home-intro-pill" to="/canvas">
                                <PanelsTopLeft aria-hidden />
                                <span>我的画布</span>
                            </Link>
                        </div>
                    </div>

                    <div className="ll-home-launchpad-grid">
                        <button
                            type="button"
                            className="ll-home-create-canvas"
                            onPointerEnter={preloadCanvas}
                            onFocus={preloadCanvas}
                            onClick={createFreeCanvas}
                        >
                            <span className="ll-home-create-plus" aria-hidden>
                                <Plus />
                            </span>
                            <strong>新建自由画布</strong>
                            <span className="ll-home-create-sub">把灵感文字、参考图与生成视频连接在同一画布上协同创作</span>
                        </button>

                        <div className="ll-home-tool-grid">
                            {visibleTools.map((tool) => {
                                const Icon = tool.icon;
                                return (
                                    <button key={tool.id} type="button" className="ll-home-tool-card" onClick={() => navigate(tool.destination)}>
                                        <span className="ll-home-tool-heading">
                                            <span className="ll-home-tool-icon" aria-hidden>
                                                <Icon />
                                            </span>
                                            <ArrowRight className="ll-home-tool-arrow" aria-hidden />
                                        </span>
                                        <span className="ll-home-tool-meta">
                                            <span className="ll-home-tool-name">{tool.title}</span>
                                            {tool.badge ? <span className="ll-home-tool-badge">{tool.badge}</span> : null}
                                        </span>
                                        <span className="ll-home-tool-description">{tool.description}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </section>

                <HomeAgentComposer onSubmitPrompt={handleAgentPrompt} />

                <HomeHeroCarousel reducedMotion={reducedMotion} onNavigate={(destination) => navigate(destination)} />

                <section id="ll-tv-show" className="ll-home-tv" aria-labelledby="ll-tv-show-title">
                    <div className="ll-home-tv-toolbar">
                        <div className="ll-home-tv-heading">
                            <h2 id="ll-tv-show-title">精选案例展映</h2>
                            <span>悬停自动预览 · 点击一键做同款</span>
                        </div>
                        <div className="ll-home-tv-controls">
                            <button
                                type="button"
                                className="ll-home-favorites-filter"
                                aria-pressed={favoritesOnly}
                                onClick={() => {
                                    setFavoritesOnly((current) => !current);
                                    setActiveCategory("全部");
                                }}
                            >
                                <Heart aria-hidden />
                                <span>我的收藏{favoriteIds.length ? ` (${favoriteIds.length})` : ""}</span>
                            </button>

                            <div className="ll-home-category-track" role="tablist" aria-label="案例分类">
                                {HOME_SHOWCASE_CATEGORIES.map((category) => (
                                    <button
                                        key={category}
                                        type="button"
                                        role="tab"
                                        aria-selected={activeCategory === category && !favoritesOnly}
                                        className={activeCategory === category && !favoritesOnly ? "is-active" : undefined}
                                        onClick={() => {
                                            setFavoritesOnly(false);
                                            setActiveCategory(category);
                                        }}
                                    >
                                        {category}
                                    </button>
                                ))}
                            </div>

                            <label className="ll-home-search">
                                <input
                                    value={searchQuery}
                                    placeholder="搜索案例或风格…"
                                    aria-label="搜索精选案例"
                                    onChange={(event) => setSearchQuery(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === "Escape") setSearchQuery("");
                                    }}
                                />
                                {searchQuery ? (
                                    <button type="button" aria-label="清空搜索" onClick={() => setSearchQuery("")}>
                                        <X aria-hidden />
                                    </button>
                                ) : (
                                    <Search aria-hidden />
                                )}
                            </label>
                        </div>
                    </div>

                    {filteredShows.length ? (
                        <div className="ll-home-show-grid" aria-live="polite">
                            {filteredShows.map((item) => (
                                <ShowcaseCard
                                    key={item.id}
                                    item={item}
                                    liked={favoriteIds.includes(item.id)}
                                    allowPreview={!reducedMotion}
                                    onToggleLike={() => toggleFavorite(item.id)}
                                    onInspect={() => setPreviewItem(item)}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="ll-home-no-results">
                            <Search aria-hidden />
                            <strong>暂无匹配的精选案例</strong>
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery("");
                                    setActiveCategory("全部");
                                    setFavoritesOnly(false);
                                }}
                            >
                                查看全部案例
                            </button>
                        </div>
                    )}
                </section>

                <HomeFaqSection />
            </div>

            <button
                type="button"
                className={`ll-home-scroll-top ${showScrollTop ? "is-visible" : ""}`}
                aria-label="回到顶部"
                tabIndex={showScrollTop ? 0 : -1}
                onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" })}
            >
                <ArrowUp aria-hidden />
            </button>

            <Modal
                open={Boolean(previewItem)}
                title={previewItem?.title}
                footer={null}
                width={760}
                onCancel={() => setPreviewItem(null)}
                destroyOnHidden
            >
                {previewItem ? (
                    <div className="ll-showcase-modal-grid">
                        <video className="ll-showcase-modal-video" src={previewItem.videoSrc} poster={previewItem.coverSrc} controls autoPlay muted loop playsInline />
                        <div className="ll-showcase-modal-info">
                            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>{previewItem.description}</p>
                            <div className="ll-showcase-modal-prompt">
                                <strong style={{ display: "block", marginBottom: 4, fontSize: 12 }}>参考提示词思路</strong>
                                {previewItem.promptPreview}
                            </div>
                            <div className="ll-showcase-modal-actions">
                                {previewItem.templateSlug ? (
                                    <Button
                                        type="primary"
                                        onClick={() => {
                                            const slug = previewItem.templateSlug;
                                            setPreviewItem(null);
                                            navigate(`/ai-video-templates/${slug}`);
                                        }}
                                    >
                                        使用此模板做同款
                                    </Button>
                                ) : null}
                                <Button
                                    onClick={() => {
                                        const params = new URLSearchParams({ mode: "video", prompt: previewItem.promptPreview });
                                        setPreviewItem(null);
                                        navigate(`/create?${params.toString()}`);
                                    }}
                                >
                                    带提示词去快速创作
                                </Button>
                            </div>
                            <div style={{ fontSize: 12, opacity: 0.65 }}>
                                示例视频来源：
                                <a href={previewItem.attributionUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>
                                    {previewItem.attribution}
                                </a>
                            </div>
                        </div>
                    </div>
                ) : null}
            </Modal>
        </main>
    );
}

function HomeAgentComposer({ onSubmitPrompt }: { onSubmitPrompt: (prompt: string, files: File[], mode: CreationMode, settings?: HomeGenerationSettings) => Promise<void> }) {
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const [prompt, setPrompt] = useState("");
    const [promptHeight, setPromptHeight] = useState(28);
    const resizePrompt = useCallback((height: number) => setPromptHeight(Math.max(28, Math.min(120, height))), []);
    const [attachments, setAttachments] = useState<File[]>([]);
    const [mode, setMode] = useState<CreationMode>("video");
    const [submitting, setSubmitting] = useState(false);
    const [previewedAttachment, setPreviewedAttachment] = useState<{ name: string; url: string } | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const preferredModel = mode === "text" ? config.textModel : mode === "image" ? config.imageModel : config.videoModel;
    const imageProfile = useMemo(() => modelCapabilityConfigFor(config, config.imageModel).image!, [config, config.imageModel]);
    const videoProfile = useMemo(() => modelCapabilityConfigFor(config, config.videoModel).video!, [config, config.videoModel]);

    const [imageSettings, setImageSettings] = useState({ size: "", quality: "", count: "" });
    const [videoSettings, setVideoSettings] = useState({ ratio: "", resolution: "", seconds: "" });

    const normalizedImageSettings = useMemo(
        () => ({
            size: imageSettings.size || imageProfile.size.default || imageProfile.size.values[0] || "1:1",
            quality: imageSettings.quality || imageProfile.quality.default || "auto",
            count: imageSettings.count || "1",
        }),
        [imageProfile, imageSettings],
    );

    const normalizedVideoSettings = useMemo(
        () => ({
            ratio: videoSettings.ratio || videoProfile.ratios[0] || "16:9",
            resolution: videoSettings.resolution || videoProfile.resolutions[0] || "720p",
            seconds: videoSettings.seconds || String(videoDurationOptions(videoProfile)[0] || 5),
        }),
        [videoProfile, videoSettings],
    );

    const referenceLimits = useMemo<Record<HomeAttachmentKind, number>>(
        () =>
            mode === "text"
                ? { image: 6, video: 2, audio: 2, file: 4 }
                : mode === "image"
                  ? { image: Math.max(1, imageProfile.references.maxImages), video: 0, audio: 0, file: 0 }
                  : {
                        image: Math.max(1, videoProfile.references.maxImages),
                        video: videoProfile.references.maxVideos,
                        audio: videoProfile.references.maxAudios,
                        file: 0,
                    },
        [imageProfile, mode, videoProfile],
    );

    const attachmentCounts = useMemo(() => countHomeAttachments(attachments), [attachments]);
    const acceptedTypes = HOME_ATTACHMENT_KINDS.filter((kind) => referenceLimits[kind] > 0)
        .map((kind) => HOME_ATTACHMENT_ACCEPT[kind])
        .join(",");

    const attachmentPreviews = useMemo(
        () =>
            attachments.map((file) => ({
                file,
                url: file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
            })),
        [attachments],
    );
    const mentionReferences = useMemo(() => homeMentionReferences(attachmentPreviews), [attachmentPreviews]);

    useEffect(
        () => () => {
            attachmentPreviews.forEach((item) => {
                if (item.url) URL.revokeObjectURL(item.url);
            });
        },
        [attachmentPreviews],
    );

    const selectMode = (nextMode: CreationMode) => {
        setMode(nextMode);
        const available = selectableModelsByCapability(config, nextMode);
        const field = nextMode === "text" ? "textModel" : nextMode === "image" ? "imageModel" : "videoModel";
        const current = nextMode === "text" ? config.textModel : nextMode === "image" ? config.imageModel : config.videoModel;
        if (!available.includes(current) && available[0]) updateConfig(field, available[0]);
    };

    const addLocalAttachments = (files: FileList | null) => {
        const counts = { ...attachmentCounts };
        const next = Array.from(files || []).filter((file) => {
            const kind = homeAttachmentKind(file);
            if (!kind || counts[kind] >= referenceLimits[kind]) return false;
            counts[kind] += 1;
            return true;
        });
        if (next.length) setAttachments((current) => [...current, ...next]);
    };

    const removeAttachment = (index: number) => {
        const nextAttachments = attachments.filter((_, itemIndex) => itemIndex !== index);
        const before = homeMentionReferences(attachments.map((file) => ({ file, url: "" })));
        const after = homeMentionReferences(nextAttachments.map((file) => ({ file, url: "" })));
        const labelFor = new Map(after.map((ref, pos) => [nextAttachments[pos], ref.label]));
        setPrompt((current) =>
            relabelHomeMentions(
                current,
                before.map((ref, pos) => [ref.label, pos === index ? "" : labelFor.get(attachments[pos]) || ""]),
            ),
        );
        setAttachments(nextAttachments);
    };

    const submit = () => {
        if (submitting || (!prompt.trim() && !attachments.length)) return;
        const settings: HomeGenerationSettings | undefined = mode === "video" ? normalizedVideoSettings : mode === "image" ? normalizedImageSettings : undefined;
        setSubmitting(true);
        void onSubmitPrompt(prompt.trim() || "请基于参考素材生成高质量视觉作品", attachments, mode, settings).finally(() => setSubmitting(false));
    };

    return (
        <section className="ll-home-agent" aria-label="快速创作输入框">
            <div className="ll-home-agent-panel">
                {attachments.length ? (
                    <div className="ll-home-agent-attachments" aria-label="已选参考附件">
                        {attachmentPreviews.map(({ file, url }, index) => {
                            const kind = homeAttachmentKind(file);
                            const Icon = kind === "video" ? Video : kind === "audio" ? Music2 : kind === "file" ? FileText : Images;
                            return (
                                <div className="ll-home-agent-attachment" key={homeAttachmentKey(file)} title={`@${mentionReferences[index]?.label ?? ""} ${file.name}`}>
                                    {url ? (
                                        <button type="button" className="ll-home-agent-attachment-preview" aria-label={file.name} onClick={() => setPreviewedAttachment({ name: file.name, url })}>
                                            <img src={url} alt="" />
                                        </button>
                                    ) : (
                                        <span className="ll-home-agent-attachment-icon" aria-hidden>
                                            <Icon />
                                        </span>
                                    )}
                                    <span className="ll-home-agent-attachment-name">{file.name}</span>
                                    <button type="button" className="ll-home-agent-attachment-remove" aria-label={`移除 ${file.name}`} onClick={() => removeAttachment(index)}>
                                        <X aria-hidden />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                ) : null}

                <form
                    className="ll-home-agent-composer"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                >
                    <button type="button" className="ll-home-agent-attach" aria-label="上传参考图或素材" title="上传参考素材" disabled={!acceptedTypes} onClick={() => fileInputRef.current?.click()}>
                        <Plus aria-hidden />
                    </button>
                    <CanvasResourceMentionTextarea
                        ref={inputRef}
                        value={prompt}
                        references={mentionReferences}
                        onChange={(nextValue) => setPrompt(nextValue)}
                        onSubmit={() => submit()}
                        rows={1}
                        mentionMenuWidth={300}
                        containerClassName="ll-home-agent-input"
                        onContentSizeChange={resizePrompt}
                        style={{ height: promptHeight }}
                        placeholder={attachments.length ? "输入画面描述，输入 @ 可精准引用已添加素材…" : "输入你的画面灵感、脚本创意或视频构想，回车直达创作工作台…"}
                        aria-label="创作提示词输入框"
                    />
                    <input
                        ref={fileInputRef}
                        className="ll-home-agent-file-input"
                        type="file"
                        accept={acceptedTypes}
                        multiple
                        tabIndex={-1}
                        onChange={(event) => {
                            addLocalAttachments(event.target.files);
                            event.currentTarget.value = "";
                        }}
                    />
                    <button type="submit" className="ll-home-agent-send" aria-label="开始创作" disabled={submitting || (!prompt.trim() && !attachments.length)}>
                        <ArrowUp aria-hidden />
                    </button>
                </form>

                <div className="ll-home-agent-mode-rail">
                    <div className="ll-home-mode-tabs" role="tablist" aria-label="创作类型">
                        {(
                            [
                                { value: "video", label: "视频", icon: Film },
                                { value: "image", label: "图片", icon: Images },
                                { value: "text", label: "对话", icon: MessageSquareText },
                            ] as const
                        ).map(({ value, label, icon: Icon }) => (
                            <button key={value} type="button" role="tab" aria-selected={mode === value} className={mode === value ? "is-active" : undefined} onClick={() => selectMode(value)}>
                                <Icon aria-hidden />
                                <span>{label}</span>
                            </button>
                        ))}
                    </div>

                    <ModelPicker
                        config={config}
                        value={preferredModel}
                        capability={mode}
                        onChange={(model) => updateConfig(mode === "text" ? "textModel" : mode === "image" ? "imageModel" : "videoModel", model)}
                        placeholder={mode === "text" ? "选择对话模型" : mode === "image" ? "选择图片模型" : "选择视频模型"}
                        showSelectedPrice={false}
                        showOptionPrices={false}
                    />

                    {mode === "video" || mode === "image" ? (
                        <HomeOutputSettings
                            mode={mode}
                            imageProfile={imageProfile}
                            imageSettings={normalizedImageSettings}
                            setImageSettings={setImageSettings}
                            videoProfile={videoProfile}
                            videoSettings={normalizedVideoSettings}
                            setVideoSettings={setVideoSettings}
                        />
                    ) : null}
                </div>

                <div className="ll-home-agent-starters" aria-label="推荐灵感方向">
                    {AGENT_STARTERS.map((starter) => (
                        <button
                            key={starter.label}
                            type="button"
                            className="ll-home-agent-starter-btn"
                            onClick={() => {
                                selectMode(starter.mode);
                                setPrompt(starter.prompt);
                                window.requestAnimationFrame(() => inputRef.current?.focus());
                            }}
                        >
                            <img src={starter.cover} alt="" loading="lazy" />
                            <span>{starter.label}</span>
                            <small>{starter.hint}</small>
                        </button>
                    ))}
                    <Link className="ll-home-agent-starter-btn" to="/skills">
                        <Sparkles style={{ width: 14, height: 14, color: "var(--ll-accent)", marginLeft: 4 }} aria-hidden />
                        <span>更多技能模板</span>
                    </Link>
                </div>
            </div>

            <Modal open={Boolean(previewedAttachment)} title={previewedAttachment?.name} footer={null} onCancel={() => setPreviewedAttachment(null)}>
                {previewedAttachment ? <img src={previewedAttachment.url} alt={previewedAttachment.name} style={{ width: "100%", borderRadius: 10 }} /> : null}
            </Modal>
        </section>
    );
}

function HomeOutputSettings({
    mode,
    imageProfile,
    imageSettings,
    setImageSettings,
    videoProfile,
    videoSettings,
    setVideoSettings,
}: {
    mode: "image" | "video";
    imageProfile: ImageCapabilityConfig;
    imageSettings: { size: string; quality: string; count: string };
    setImageSettings: Dispatch<SetStateAction<{ size: string; quality: string; count: string }>>;
    videoProfile: VideoCapabilityConfig;
    videoSettings: { ratio: string; resolution: string; seconds: string };
    setVideoSettings: Dispatch<SetStateAction<{ ratio: string; resolution: string; seconds: string }>>;
}) {
    const [open, setOpen] = useState(false);
    const imageSizes = imageProfile.size.parameter === "none" ? [] : imageProfile.size.values.filter(Boolean).slice(0, 9);
    const summary = mode === "video" ? [videoSettings.ratio, videoSettings.resolution, `${videoSettings.seconds}s`].filter(Boolean).join(" · ") : [imageSettings.size, `${imageSettings.count}张`].filter(Boolean).join(" · ");

    const content: ReactNode =
        mode === "video" ? (
            <div className="ll-home-agent-settings-panel">
                {videoProfile.ratios.length ? (
                    <section className="ll-home-agent-setting-section">
                        <header>
                            <h3>画幅比例</h3>
                            <span>{videoSettings.ratio}</span>
                        </header>
                        <div className="ll-home-agent-setting-grid">
                            {videoProfile.ratios.map((value) => (
                                <button key={value} type="button" className={value === videoSettings.ratio ? "is-selected" : undefined} onClick={() => setVideoSettings((cur) => ({ ...cur, ratio: value }))}>
                                    {value}
                                </button>
                            ))}
                        </div>
                    </section>
                ) : null}
                {videoProfile.resolutions.length ? (
                    <section className="ll-home-agent-setting-section">
                        <header>
                            <h3>清晰度</h3>
                            <span>{videoSettings.resolution}</span>
                        </header>
                        <div className="ll-home-agent-setting-grid">
                            {videoProfile.resolutions.map((value) => (
                                <button key={value} type="button" className={value === videoSettings.resolution ? "is-selected" : undefined} onClick={() => setVideoSettings((cur) => ({ ...cur, resolution: value }))}>
                                    {value}
                                </button>
                            ))}
                        </div>
                    </section>
                ) : null}
                <section className="ll-home-agent-setting-section">
                    <header>
                        <h3>视频时长</h3>
                        <span>{videoSettings.seconds}s</span>
                    </header>
                    <div className="ll-home-agent-setting-grid">
                        {videoDurationOptions(videoProfile).map((value) => (
                            <button key={value} type="button" className={String(value) === videoSettings.seconds ? "is-selected" : undefined} onClick={() => setVideoSettings((cur) => ({ ...cur, seconds: String(value) }))}>
                                {value}s
                            </button>
                        ))}
                    </div>
                </section>
            </div>
        ) : (
            <div className="ll-home-agent-settings-panel">
                {imageSizes.length ? (
                    <section className="ll-home-agent-setting-section">
                        <header>
                            <h3>画幅尺寸</h3>
                            <span>{imageSettings.size}</span>
                        </header>
                        <div className="ll-home-agent-setting-grid">
                            {imageSizes.map((value) => (
                                <button key={value} type="button" className={value === imageSettings.size ? "is-selected" : undefined} onClick={() => setImageSettings((cur) => ({ ...cur, size: value }))}>
                                    {value}
                                </button>
                            ))}
                        </div>
                    </section>
                ) : null}
                <section className="ll-home-agent-setting-section">
                    <header>
                        <h3>生成张数</h3>
                        <span>{imageSettings.count} 张</span>
                    </header>
                    <div className="ll-home-agent-setting-grid">
                        {["1", "2", "4"].map((value) => (
                            <button key={value} type="button" className={value === imageSettings.count ? "is-selected" : undefined} onClick={() => setImageSettings((cur) => ({ ...cur, count: value }))}>
                                {value} 张
                            </button>
                        ))}
                    </div>
                </section>
            </div>
        );

    return (
        <Popover open={open} onOpenChange={setOpen} trigger="click" placement="bottom" content={content}>
            <button type="button" className="ll-home-agent-output-settings" aria-expanded={open}>
                <SlidersHorizontal aria-hidden />
                <span>{summary}</span>
                <ChevronDown aria-hidden />
            </button>
        </Popover>
    );
}

function HomeHeroCarousel({ reducedMotion, onNavigate }: { reducedMotion: boolean; onNavigate: (destination: string) => void }) {
    const [activeIndex, setActiveIndex] = useState(0);

    useEffect(() => {
        if (reducedMotion) return;
        const timer = window.setInterval(() => {
            if (!document.hidden) setActiveIndex((current) => (current + 1) % HERO_SLIDES.length);
        }, 6500);
        return () => window.clearInterval(timer);
    }, [reducedMotion]);

    const slide = HERO_SLIDES[activeIndex];
    const step = (offset: number) => setActiveIndex((current) => (current + offset + HERO_SLIDES.length) % HERO_SLIDES.length);

    return (
        <section className="ll-home-hero" aria-label="精选功能轮播">
            <button type="button" className="ll-home-hero-stage" onClick={() => onNavigate(slide.destination)}>
                <div className={`ll-home-hero-slide ${slide.themeClass}`}>
                    <div className="ll-home-hero-copy">
                        <span className="ll-home-hero-eyebrow">
                            <Sparkles style={{ width: 13, height: 13 }} aria-hidden />
                            {slide.eyebrow}
                        </span>
                        <strong className="ll-home-hero-title">{slide.title}</strong>
                        <p className="ll-home-hero-desc">{slide.description}</p>
                        <span className="ll-home-hero-cta">
                            <span>{slide.cta}</span>
                            <ArrowRight aria-hidden />
                        </span>
                    </div>
                    <div className="ll-home-hero-media-deck" aria-hidden>
                        {slide.previews.map((media, idx) => (
                            <span key={media.cover} className="ll-home-hero-media-card">
                                {!reducedMotion && idx === 0 ? (
                                    <video src={media.video} poster={media.cover} autoPlay muted loop playsInline preload="metadata" />
                                ) : (
                                    <img src={media.cover} alt="" loading="lazy" />
                                )}
                            </span>
                        ))}
                    </div>
                </div>
            </button>

            <button type="button" className="ll-home-hero-arrow is-previous" aria-label="上一张" onClick={() => step(-1)}>
                <ArrowLeft aria-hidden />
            </button>
            <button type="button" className="ll-home-hero-arrow is-next" aria-label="下一张" onClick={() => step(1)}>
                <ArrowRight aria-hidden />
            </button>

            <div className="ll-home-hero-dots" role="group" aria-label="切换轮播">
                {HERO_SLIDES.map((item, index) => (
                    <button key={item.id} type="button" className={index === activeIndex ? "is-active" : undefined} aria-label={item.eyebrow} aria-pressed={index === activeIndex} onClick={() => setActiveIndex(index)} />
                ))}
            </div>
        </section>
    );
}

function ShowcaseCard({
    item,
    liked,
    allowPreview,
    onToggleLike,
    onInspect,
}: {
    item: HomeShowcaseItem;
    liked: boolean;
    allowPreview: boolean;
    onToggleLike: () => void;
    onInspect: () => void;
}) {
    const [previewActive, setPreviewActive] = useState(false);
    const [previewFailed, setPreviewFailed] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        if (previewActive && allowPreview) {
            void video.play().catch(() => setPreviewFailed(true));
        } else {
            video.pause();
        }
    }, [allowPreview, previewActive]);

    const onBlur = (event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPreviewActive(false);
    };

    return (
        <article
            className="ll-home-card"
            onMouseEnter={() => {
                setPreviewFailed(false);
                setPreviewActive(true);
            }}
            onMouseLeave={() => setPreviewActive(false)}
            onFocusCapture={() => setPreviewActive(true)}
            onBlurCapture={onBlur}
        >
            <div className="ll-home-card-media" role="button" tabIndex={0} aria-label={`预览 ${item.title}`} onClick={onInspect} onKeyDown={(e) => e.key === "Enter" && onInspect()}>
                <img src={item.coverSrc} alt={item.title} loading="lazy" decoding="async" />
                {previewActive && allowPreview && !previewFailed ? (
                    <video ref={videoRef} src={item.videoSrc} poster={item.coverSrc} muted loop playsInline preload="metadata" onError={() => setPreviewFailed(true)} />
                ) : null}
                <button
                    type="button"
                    className={`ll-home-card-fav ${liked ? "is-liked" : ""}`}
                    aria-label={liked ? "取消收藏" : "收藏案例"}
                    aria-pressed={liked}
                    onClick={(event) => {
                        event.stopPropagation();
                        onToggleLike();
                    }}
                >
                    <Heart fill={liked ? "currentColor" : "none"} aria-hidden />
                </button>
                <span className="ll-home-card-preview-badge">
                    <Film aria-hidden />
                    <span>{item.durationLabel} · 悬停播片</span>
                </span>
            </div>

            <div className="ll-home-card-body">
                <span className="ll-home-card-author">
                    <span className="ll-home-card-avatar" aria-hidden>
                        {item.author.slice(0, 1)}
                    </span>
                    <span>{item.author}</span>
                </span>
                <strong>{item.title}</strong>
                <small>{item.description}</small>
            </div>

            <div className="ll-home-card-footer">
                <button type="button" className="ll-home-card-preview-btn" onClick={onInspect}>
                    查看提示词
                </button>
                {item.templateSlug ? (
                    <Link className="ll-home-card-process" to={`/ai-video-templates/${item.templateSlug}`}>
                        <span>做同款</span>
                        <ArrowRight aria-hidden />
                    </Link>
                ) : null}
            </div>
        </article>
    );
}

function HomeFaqSection() {
    const [openIdx, setOpenIdx] = useState<number | null>(0);
    return (
        <section className="ll-home-geo-section" aria-labelledby="ll-geo-faq-heading">
            <header className="ll-home-geo-header">
                <span className="ll-home-geo-tag">FAQ</span>
                <h2 id="ll-geo-faq-heading">常见问题</h2>
            </header>
            <div className="ll-home-geo-accordion">
                {HOME_FAQS.map((faq, idx) => {
                    const isOpen = openIdx === idx;
                    return (
                        <article key={faq.q} className="ll-home-geo-item">
                            <button type="button" className="ll-home-geo-trigger" aria-expanded={isOpen} onClick={() => setOpenIdx((prev) => (prev === idx ? null : idx))}>
                                <h3>{faq.q}</h3>
                                <ChevronDown className={`ll-home-geo-chevron ${isOpen ? "is-rotated" : ""}`} aria-hidden />
                            </button>
                            {isOpen ? (
                                <div className="ll-home-geo-panel">
                                    <p>{faq.a}</p>
                                </div>
                            ) : null}
                        </article>
                    );
                })}
            </div>
        </section>
    );
}

async function homeAttachmentAsset(file: File) {
    if (file.type.startsWith("image/")) {
        const { uploadImage } = await import("@/services/image-storage");
        const uploaded = await uploadImage(file);
        return creationImageAsset({ title: file.name, uploaded, metadata: { source: "home-agent", fileName: file.name } });
    }
    if (file.type.startsWith("video/")) {
        const { uploadMediaFile } = await import("@/services/file-storage");
        const uploaded = await uploadMediaFile(file, "home-agent-video");
        return creationVideoAsset({ title: file.name, uploaded, metadata: { source: "home-agent", fileName: file.name } });
    }
    if (file.type.startsWith("audio/")) {
        const { uploadMediaFile } = await import("@/services/file-storage");
        const uploaded = await uploadMediaFile(file, "home-agent-audio");
        return creationAudioAsset({ title: file.name, uploaded, metadata: { source: "home-agent", fileName: file.name } });
    }
    throw new Error(`暂不支持该文件格式：${file.name}`);
}
