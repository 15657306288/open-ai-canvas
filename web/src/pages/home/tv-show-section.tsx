import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { App } from "antd";
import {
    AlertCircle,
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Film,
    Heart,
    LayoutGrid,
    LoaderCircle,
    RefreshCw,
    Search,
    Sparkles,
    X,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { loadCanvasProjectPage } from "@/lib/workspace-route-modules";
import { categoryLabel } from "@/pages/ai-video-templates/components/categories";
import { listAIVideoTemplates } from "@/services/api/ai-video-templates";
import { cloneHomeWork, listPublicHomeWorks, type PublicHomeWork } from "@/services/api/home-works";
import { useUserStore } from "@/stores/use-user-store";
import type { AIVideoTemplateCard } from "@/types/ai-video-template";
import "./tv-show-section.css";

const FAVORITES_STORAGE_KEY = "yingce_home_tv_favorites";
const TEMPLATE_FALLBACK_LIMIT = 24;
const DEFAULT_ALL_VISIBLE_COUNT = 16;

type TVShowCardItem =
    | {
          kind: "canvas";
          id: string;
          workId: string;
          title: string;
          description: string;
          category: string;
          categories: string[];
          coverUrl: string;
          videoUrl: string;
          authorName: string;
          authorAvatar: string;
          hasCanvas: boolean;
      }
    | {
          kind: "template";
          id: string;
          slug: string;
          title: string;
          description: string;
          category: string;
          categories: string[];
          coverUrl: string;
          videoUrl: string;
          authorName: string;
          authorAvatar: string;
      };

function readFavoriteIds(): string[] {
    if (typeof window === "undefined") return [];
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
    const [reducedMotion, setReducedMotion] = useState(() =>
        typeof window === "undefined" ? false : window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    useEffect(() => {
        const media = window.matchMedia("(prefers-reduced-motion: reduce)");
        const onChange = () => setReducedMotion(media.matches);
        onChange();
        media.addEventListener("change", onChange);
        return () => media.removeEventListener("change", onChange);
    }, []);
    return reducedMotion;
}

function authorInitial(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) return "创";
    return Array.from(trimmed)[0] || "创";
}

function toCanvasCard(work: PublicHomeWork): TVShowCardItem {
    const primaryCategory = work.category.trim() || "精选画布";
    const categories = primaryCategory === "精选画布" ? ["精选画布"] : ["精选画布", primaryCategory];
    return {
        kind: "canvas",
        id: work.id,
        workId: work.id,
        title: work.title,
        description: work.description || "平台精选画布，一键复制即可继续编辑",
        category: primaryCategory,
        categories,
        coverUrl: work.coverUrl,
        videoUrl: work.videoUrl,
        authorName: work.authorName || "精选创作者",
        authorAvatar: work.authorAvatar,
        hasCanvas: work.hasCanvas,
    };
}

function toTemplateCard(tpl: AIVideoTemplateCard): TVShowCardItem {
    const labels = (tpl.categories || []).map((cat) => categoryLabel(cat)).filter(Boolean);
    const primary = labels[0] || "视频模板";
    return {
        kind: "template",
        id: `tpl:${tpl.slug}`,
        slug: tpl.slug,
        title: tpl.title,
        description: tpl.headline || "上传照片即可生成同款镜头",
        category: primary,
        categories: labels.length ? labels : ["视频模板"],
        coverUrl: tpl.coverUrl,
        videoUrl: tpl.previewUrl,
        authorName: "AI 视频模板",
        authorAvatar: "",
    };
}

type TVShowCardProps = {
    item: TVShowCardItem;
    favorited: boolean;
    cloning: boolean;
    reducedMotion: boolean;
    onToggleFavorite: (id: string) => void;
    onSelect: (item: TVShowCardItem) => void;
};

function TVShowCard({ item, favorited, cloning, reducedMotion, onToggleFavorite, onSelect }: TVShowCardProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [hovered, setHovered] = useState(false);
    const [videoPlaying, setVideoPlaying] = useState(false);
    const hasVideo = Boolean(item.videoUrl.trim());
    const ctaText = item.kind === "canvas" ? "打开可编辑画布" : "做同款视频";

    useEffect(() => {
        const video = videoRef.current;
        if (!video || !hasVideo || reducedMotion) return;
        if (hovered) {
            const playPromise = video.play();
            if (playPromise && typeof playPromise.then === "function") {
                playPromise.then(() => setVideoPlaying(true)).catch(() => setVideoPlaying(false));
            }
        } else {
            video.pause();
            try {
                video.currentTime = 0;
            } catch {
                // ignore seek before ready
            }
            setVideoPlaying(false);
        }
    }, [hovered, hasVideo, reducedMotion]);

    const handleActivate = () => {
        if (cloning) return;
        onSelect(item);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleActivate();
        }
    };

    return (
        <article
            className={`yc-tvs-card${hovered ? " is-previewing" : ""}${videoPlaying ? " is-playing" : ""}${cloning ? " is-cloning" : ""}`}
            tabIndex={0}
            role="button"
            aria-label={`${item.title}，${ctaText}`}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={() => setHovered(false)}
            onClick={handleActivate}
            onKeyDown={handleKeyDown}
        >
            <div className="yc-tvs-card-media">
                <img src={item.coverUrl} alt={item.title} loading="lazy" decoding="async" draggable={false} />
                {hasVideo && !reducedMotion && hovered ? (
                    <video
                        ref={videoRef}
                        src={item.videoUrl}
                        poster={item.coverUrl}
                        muted
                        loop
                        playsInline
                        preload="auto"
                    />
                ) : null}

                <span className={`yc-tvs-card-kind-tag${item.kind === "canvas" ? " is-canvas" : ""}`}>
                    {item.kind === "canvas" ? "可编辑画布" : item.category}
                </span>

                <button
                    type="button"
                    className={`yc-tvs-card-fav${favorited ? " is-favorited" : ""}`}
                    aria-label={favorited ? "取消收藏" : "收藏"}
                    aria-pressed={favorited}
                    onClick={(event) => {
                        event.stopPropagation();
                        onToggleFavorite(item.id);
                    }}
                >
                    <Heart fill={favorited ? "currentColor" : "none"} aria-hidden="true" />
                </button>

                {hasVideo ? (
                    <span className="yc-tvs-card-play-badge" aria-hidden="true">
                        <Film />
                        <span>悬停播放</span>
                    </span>
                ) : null}
            </div>

            <div className="yc-tvs-card-body">
                <div className="yc-tvs-card-author">
                    <span className="yc-tvs-card-avatar" aria-hidden="true">
                        {item.authorAvatar ? (
                            <img src={item.authorAvatar} alt="" loading="lazy" decoding="async" />
                        ) : (
                            authorInitial(item.authorName)
                        )}
                    </span>
                    <span className="yc-tvs-card-author-name">{item.authorName}</span>
                </div>
                <strong className="yc-tvs-card-title">{item.title}</strong>
                <small className="yc-tvs-card-desc">{item.description}</small>

                <button
                    type="button"
                    className="yc-tvs-card-cta"
                    disabled={cloning}
                    onClick={(event) => {
                        event.stopPropagation();
                        handleActivate();
                    }}
                >
                    {cloning ? (
                        <>
                            <LoaderCircle className="yc-tvs-spin" aria-hidden="true" />
                            <span>正在打开…</span>
                        </>
                    ) : (
                        <>
                            <span>{ctaText}</span>
                            <ArrowRight aria-hidden="true" />
                        </>
                    )}
                </button>
            </div>
        </article>
    );
}

export default function HomeTVShowSection() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const user = useUserStore((state) => state.user);
    const reducedMotion = useReducedMotionPreference();

    const categoryTrackRef = useRef<HTMLDivElement>(null);
    const autoCloneHandledRef = useRef("");

    const [activeCategory, setActiveCategory] = useState("全部");
    const [favoritesOnly, setFavoritesOnly] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [favoriteIds, setFavoriteIds] = useState<string[]>(readFavoriteIds);
    const [cloningWorkId, setCloningWorkId] = useState("");

    const worksQuery = useQuery({
        queryKey: ["public-home-works"],
        queryFn: () => listPublicHomeWorks(),
        staleTime: 60_000,
    });

    const templatesQuery = useQuery({
        queryKey: ["home-tv-fallback-templates"],
        queryFn: () => listAIVideoTemplates({ sort: "hot", limit: TEMPLATE_FALLBACK_LIMIT, locale: "zh-CN" }),
        staleTime: 120_000,
    });

    const canvasCards = useMemo(() => (worksQuery.data?.items || []).map(toCanvasCard), [worksQuery.data?.items]);
    const templateCards = useMemo(() => (templatesQuery.data?.items || []).map(toTemplateCard), [templatesQuery.data?.items]);
    const templateTotal = templatesQuery.data?.total ?? templateCards.length;

    const mergedItems = useMemo<TVShowCardItem[]>(() => {
        // 平台精选画布始终排在最前面；不足时用在线 AI 视频模板兜底填充，确保永不空屏。
        if (canvasCards.length === 0) return templateCards;
        return [...canvasCards, ...templateCards];
    }, [canvasCards, templateCards]);

    const categories = useMemo(() => {
        const ordered: string[] = ["全部"];
        const pushUnique = (label: string) => {
            const clean = label.trim();
            if (clean && !ordered.includes(clean)) ordered.push(clean);
        };
        if (canvasCards.length > 0) {
            pushUnique("精选画布");
            for (const item of canvasCards) pushUnique(item.category);
        }
        for (const item of templateCards) {
            for (const cat of item.categories) pushUnique(cat);
        }
        return ordered;
    }, [canvasCards, templateCards]);

    const filteredItems = useMemo(() => {
        const keyword = searchQuery.trim().toLowerCase();
        const favSet = favoritesOnly ? new Set(favoriteIds) : null;
        const matched = mergedItems.filter((item) => {
            if (favSet && !favSet.has(item.id)) return false;
            if (activeCategory !== "全部" && !item.categories.includes(activeCategory)) return false;
            if (keyword) {
                const haystack = `${item.title} ${item.description} ${item.authorName} ${item.categories.join(" ")}`.toLowerCase();
                if (!haystack.includes(keyword)) return false;
            }
            return true;
        });
        const isDefaultView = !favoritesOnly && activeCategory === "全部" && !keyword;
        if (isDefaultView && matched.length > DEFAULT_ALL_VISIBLE_COUNT) {
            const keepCount = Math.max(DEFAULT_ALL_VISIBLE_COUNT, canvasCards.length);
            return matched.slice(0, keepCount);
        }
        return matched;
    }, [activeCategory, canvasCards.length, favoriteIds, favoritesOnly, mergedItems, searchQuery]);

    const toggleFavorite = useCallback((id: string) => {
        setFavoriteIds((current) => {
            const next = current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id];
            try {
                window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
            } catch {
                // ignore storage errors
            }
            return next;
        });
    }, []);

    const runCloneAndNavigate = useCallback(
        async (workId: string) => {
            if (!workId || cloningWorkId) return;
            setCloningWorkId(workId);
            void loadCanvasProjectPage().catch(() => undefined);
            try {
                const cloned = await cloneHomeWork(workId);
                navigate(`/canvas/${encodeURIComponent(cloned.projectId)}`);
            } catch (error) {
                message.error(error instanceof Error ? error.message : "打开可编辑画布失败，请稍后重试");
            } finally {
                setCloningWorkId("");
            }
        },
        [cloningWorkId, message, navigate],
    );

    const handleSelectItem = useCallback(
        (item: TVShowCardItem) => {
            if (item.kind === "template") {
                navigate(`/ai-video-templates/${encodeURIComponent(item.slug)}`);
                return;
            }
            if (!item.hasCanvas) {
                message.info("该精选作品暂未关联可编辑画布");
                return;
            }
            if (!user) {
                const nextTarget = `/?cloneWork=${encodeURIComponent(item.workId)}`;
                navigate(`/login?next=${encodeURIComponent(nextTarget)}`);
                return;
            }
            void runCloneAndNavigate(item.workId);
        },
        [message, navigate, runCloneAndNavigate, user],
    );

    // 登录后携带 ?cloneWork=<id> 回跳首页时自动克隆并进入画布
    const pendingCloneWorkId = searchParams.get("cloneWork")?.trim() || "";
    useEffect(() => {
        if (!user || !pendingCloneWorkId) return;
        if (autoCloneHandledRef.current === pendingCloneWorkId) return;
        autoCloneHandledRef.current = pendingCloneWorkId;
        navigate("/", { replace: true });
        void runCloneAndNavigate(pendingCloneWorkId);
    }, [navigate, pendingCloneWorkId, runCloneAndNavigate, user]);

    const scrollCategoryTrack = useCallback((direction: -1 | 1) => {
        categoryTrackRef.current?.scrollBy({ left: direction * 220, behavior: "smooth" });
    }, []);

    const resetFilters = useCallback(() => {
        setActiveCategory("全部");
        setFavoritesOnly(false);
        setSearchQuery("");
    }, []);

    const isLoading = worksQuery.isLoading && templatesQuery.isLoading;
    const bothFailed = worksQuery.isError && templatesQuery.isError && mergedItems.length === 0;
    const isAdmin = user?.role === "admin";
    const hasActiveFilters = favoritesOnly || activeCategory !== "全部" || searchQuery.trim().length > 0;

    return (
        <section className="yc-tvs-section" aria-labelledby="yc-tv-show-title">
            <div className="yc-tvs-header">
                <div className="yc-tvs-title-wrap">
                    <h2 id="yc-tv-show-title" className="yc-tvs-title">
                        TV Show
                    </h2>
                    <span className="yc-tvs-subtitle">
                        {canvasCards.length > 0 ? `精选画布 ${canvasCards.length} · 热门视频模板 ${templateTotal}` : `精选视频模板 ${templateTotal} 款`}
                    </span>
                </div>
                <div className="yc-tvs-header-actions">
                    {isAdmin ? (
                        <Link to="/admin/home-works" className="yc-tvs-header-link">
                            <LayoutGrid aria-hidden="true" />
                            <span>精选管理</span>
                        </Link>
                    ) : null}
                    <Link to="/ai-video-templates" className="yc-tvs-header-link is-accent">
                        <span>全部视频模板</span>
                        <ArrowRight aria-hidden="true" />
                    </Link>
                </div>
            </div>

            <div className="yc-tvs-controls">
                <button
                    type="button"
                    className="yc-tvs-fav-toggle"
                    aria-pressed={favoritesOnly}
                    onClick={() => setFavoritesOnly((prev) => !prev)}
                >
                    <Heart fill={favoritesOnly ? "currentColor" : "none"} aria-hidden="true" />
                    <span>收藏</span>
                </button>

                <div className="yc-tvs-cat-shell">
                    <button
                        type="button"
                        className="yc-tvs-cat-arrow"
                        aria-label="向左滚动分类"
                        onClick={() => scrollCategoryTrack(-1)}
                    >
                        <ChevronLeft aria-hidden="true" />
                    </button>

                    <div ref={categoryTrackRef} className="yc-tvs-cat-track" role="tablist" aria-label="TV Show 分类">
                        {categories.map((category) => {
                            const active = activeCategory === category;
                            return (
                                <button
                                    key={category}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    className={`yc-tvs-cat-pill${active ? " is-active" : ""}`}
                                    onClick={() => setActiveCategory(category)}
                                >
                                    {category}
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        className="yc-tvs-cat-arrow"
                        aria-label="向右滚动分类"
                        onClick={() => scrollCategoryTrack(1)}
                    >
                        <ChevronRight aria-hidden="true" />
                    </button>
                </div>

                <label className="yc-tvs-search">
                    <input
                        type="search"
                        value={searchQuery}
                        placeholder="请输入搜索内容"
                        aria-label="搜索 TV Show 作品与模板"
                        onChange={(event) => setSearchQuery(event.target.value)}
                    />
                    <span className="yc-tvs-search-actions">
                        {searchQuery ? (
                            <button
                                type="button"
                                className="yc-tvs-search-clear"
                                aria-label="清空搜索"
                                onClick={() => setSearchQuery("")}
                            >
                                <X aria-hidden="true" />
                            </button>
                        ) : null}
                        <span className="yc-tvs-search-icon" aria-hidden="true">
                            <Search />
                        </span>
                    </span>
                </label>
            </div>

            {isLoading ? (
                <div className="yc-tvs-grid" aria-busy="true" aria-label="正在加载 TV Show">
                    {Array.from({ length: 8 }).map((_, index) => (
                        <div key={index} className="yc-tvs-skeleton-card">
                            <div className="yc-tvs-skeleton-media" />
                            <div className="yc-tvs-skeleton-line is-short" />
                            <div className="yc-tvs-skeleton-line is-title" />
                            <div className="yc-tvs-skeleton-line is-desc" />
                        </div>
                    ))}
                </div>
            ) : bothFailed ? (
                <div className="yc-tvs-state" role="alert">
                    <AlertCircle className="yc-tvs-state-icon" aria-hidden="true" />
                    <p className="yc-tvs-state-title">TV Show 加载失败</p>
                    <button
                        type="button"
                        className="yc-tvs-state-btn"
                        onClick={() => {
                            void worksQuery.refetch();
                            void templatesQuery.refetch();
                        }}
                    >
                        <RefreshCw aria-hidden="true" />
                        <span>重新加载</span>
                    </button>
                </div>
            ) : filteredItems.length === 0 ? (
                <div className="yc-tvs-state">
                    <Sparkles className="yc-tvs-state-icon" aria-hidden="true" />
                    <p className="yc-tvs-state-title">{hasActiveFilters ? "未找到匹配作品" : "暂无展示内容"}</p>
                    {hasActiveFilters ? (
                        <button type="button" className="yc-tvs-state-btn" onClick={resetFilters}>
                            <span>查看全部</span>
                        </button>
                    ) : null}
                </div>
            ) : (
                <div className="yc-tvs-grid">
                    {filteredItems.map((item) => (
                        <TVShowCard
                            key={item.id}
                            item={item}
                            favorited={favoriteIds.includes(item.id)}
                            cloning={item.kind === "canvas" && cloningWorkId === item.workId}
                            reducedMotion={reducedMotion}
                            onToggleFavorite={toggleFavorite}
                            onSelect={handleSelectItem}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}
