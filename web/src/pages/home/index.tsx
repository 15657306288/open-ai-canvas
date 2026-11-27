import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { App } from "antd";
import {
    AlertCircle,
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    Film,
    Heart,
    Home,
    Images,
    Infinity as InfinityIcon,
    LayoutGrid,
    ListChecks,
    LoaderCircle,
    LogIn,
    Menu,
    PanelsTopLeft,
    PenTool,
    Plus,
    RefreshCw,
    Search,
    ShieldCheck,
    ShoppingBag,
    Sparkles,
    Users,
    Wand2,
    X,
    type LucideIcon,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { BrandLogoFrame } from "@/components/brand/brand-logo";
import { UserAvatar } from "@/components/layout/user-avatar";
import { loadCanvasProjectPage, preloadWorkspaceRoute } from "@/lib/workspace-route-modules";
import { cloneHomeWork, HOME_WORK_CATEGORIES, listPublicHomeWorks, type PublicHomeWork } from "@/services/api/home-works";
import { trackSiteTrafficAction } from "@/services/site-traffic";
import { canvasDraftNavigationState, useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { useUserStore } from "@/stores/use-user-store";
import "./home-liblib.css";

const FAVORITES_STORAGE_KEY = "yingce_home_tv_favorites";

type RailNavItem = {
    id: string;
    label: string;
    to: string;
    icon: LucideIcon;
    active?: boolean;
};

type TooltipState = {
    label: string;
    top: number;
    left: number;
} | null;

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

type TVWorkCardProps = {
    item: PublicHomeWork;
    favorited: boolean;
    cloning: boolean;
    reducedMotion: boolean;
    onToggleFavorite: (id: string) => void;
    onOpenEditableCanvas: (item: PublicHomeWork) => void;
};

function TVWorkCard({
    item,
    favorited,
    cloning,
    reducedMotion,
    onToggleFavorite,
    onOpenEditableCanvas,
}: TVWorkCardProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [hovered, setHovered] = useState(false);
    const [videoPlaying, setVideoPlaying] = useState(false);
    const hasVideo = Boolean(item.videoUrl.trim());

    useEffect(() => {
        const video = videoRef.current;
        if (!video || !hasVideo || reducedMotion) return;
        if (hovered) {
            const playPromise = video.play();
            if (playPromise && typeof playPromise.then === "function") {
                playPromise
                    .then(() => setVideoPlaying(true))
                    .catch(() => setVideoPlaying(false));
            }
        } else {
            video.pause();
            try {
                video.currentTime = 0;
            } catch {
                // ignore seek error before metadata ready
            }
            setVideoPlaying(false);
        }
    }, [hovered, hasVideo, reducedMotion]);

    const handleCardClick = () => {
        if (cloning) return;
        onOpenEditableCanvas(item);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleCardClick();
        }
    };

    return (
        <article
            className={`yc-tv-card${hovered ? " is-previewing" : ""}${videoPlaying ? " is-playing" : ""}${cloning ? " is-cloning" : ""}`}
            tabIndex={0}
            role="button"
            aria-label={`${item.title}，打开可编辑画布`}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={() => setHovered(false)}
            onClick={handleCardClick}
            onKeyDown={handleKeyDown}
        >
            <div className="yc-tv-card-media">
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

                <button
                    type="button"
                    className={`yc-tv-card-fav-btn${favorited ? " is-favorited" : ""}`}
                    aria-label={favorited ? "取消收藏" : "收藏作品"}
                    aria-pressed={favorited}
                    onClick={(event) => {
                        event.stopPropagation();
                        onToggleFavorite(item.id);
                    }}
                >
                    <Heart fill={favorited ? "currentColor" : "none"} aria-hidden="true" />
                </button>

                {hasVideo ? (
                    <span className="yc-tv-card-badge" aria-hidden="true">
                        <Film />
                        <span>悬停播放</span>
                    </span>
                ) : null}
            </div>

            <div className="yc-tv-card-body">
                <div className="yc-tv-card-author">
                    <span className="yc-tv-card-avatar" aria-hidden="true">
                        {item.authorAvatar ? (
                            <img src={item.authorAvatar} alt="" loading="lazy" />
                        ) : (
                            <span>{authorInitial(item.authorName)}</span>
                        )}
                    </span>
                    <span className="yc-tv-card-author-name">{item.authorName || "精选创作者"}</span>
                </div>
                <h2 className="yc-tv-card-title" title={item.title}>
                    {item.title}
                </h2>
                <p className="yc-tv-card-desc" title={item.description || item.category}>
                    {item.description || item.category}
                </p>

                <button
                    type="button"
                    className="yc-tv-card-cta"
                    disabled={cloning}
                    onClick={(event) => {
                        event.stopPropagation();
                        handleCardClick();
                    }}
                >
                    {cloning ? (
                        <>
                            <LoaderCircle className="animate-spin" aria-hidden="true" />
                            <span>正在打开...</span>
                        </>
                    ) : (
                        <>
                            <span>打开可编辑画布</span>
                            <ArrowRight aria-hidden="true" />
                        </>
                    )}
                </button>
            </div>
        </article>
    );
}

export default function HomePage() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const scrollRef = useRef<HTMLDivElement>(null);
    const categoryTrackRef = useRef<HTMLDivElement>(null);
    const creatingCanvasRef = useRef(false);
    const autoCloneHandledRef = useRef("");

    const brandName = useAppearanceStore((state) => state.appearance.brandName || "影策");
    const user = useUserStore((state) => state.user);
    const features = useUserStore((state) => state.features);
    const canvasProjectsCount = useCanvasStore((state) => state.projects.length);
    const reducedMotion = useReducedMotionPreference();

    const [activeCategory, setActiveCategory] = useState<string>("全部");
    const [favoritesOnly, setFavoritesOnly] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readFavoriteIds());
    const [cloningWorkId, setCloningWorkId] = useState<string>("");
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [mobileRailOpen, setMobileRailOpen] = useState(false);
    const [tooltip, setTooltip] = useState<TooltipState>(null);

    const worksQuery = useQuery({
        queryKey: ["public", "home-works"],
        queryFn: ({ signal }) => listPublicHomeWorks({}, signal),
        staleTime: 60_000,
    });

    const categories = useMemo(() => {
        const remote = worksQuery.data?.categories;
        const base = Array.isArray(remote) && remote.length > 0 ? remote : [...HOME_WORK_CATEGORIES];
        return ["全部", ...base];
    }, [worksQuery.data?.categories]);

    const allWorks = worksQuery.data?.items || [];

    const filteredWorks = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return allWorks.filter((item) => {
            if (favoritesOnly && !favoriteIds.includes(item.id)) return false;
            if (activeCategory !== "全部" && item.category !== activeCategory) return false;
            if (needle) {
                const haystack = `${item.title} ${item.description} ${item.category} ${item.authorName}`.toLowerCase();
                if (!haystack.includes(needle)) return false;
            }
            return true;
        });
    }, [allWorks, favoritesOnly, favoriteIds, activeCategory, searchQuery]);

    const railNavItems = useMemo<RailNavItem[]>(() => {
        const items: RailNavItem[] = [
            { id: "home", label: "首页", to: "/", icon: Home, active: true },
            { id: "create", label: "创作", to: "/create", icon: PenTool },
            { id: "canvas", label: "无限画布", to: "/canvas", icon: PanelsTopLeft },
            { id: "ai-video-templates", label: "AI 视频模板", to: "/ai-video-templates", icon: Film },
            { id: "skills", label: "技能库", to: "/skills", icon: Wand2 },
        ];
        if (features.ecommerceEnabled !== false) {
            items.push({ id: "ecommerce", label: "电商工作台", to: "/ecommerce", icon: ShoppingBag });
        }
        items.push({ id: "assets", label: "资产库", to: "/assets", icon: Images });
        if (features.taskCenterEnabled !== false) {
            items.push({ id: "tasks", label: "任务中心", to: "/tasks", icon: ListChecks });
        }
        if (features.teamsEnabled !== false) {
            items.push({ id: "teams", label: "团队空间", to: "/teams", icon: Users });
        }
        if (user?.role === "admin") {
            items.push({ id: "admin", label: "管理后台", to: "/admin", icon: ShieldCheck });
        }
        return items;
    }, [features.ecommerceEnabled, features.taskCenterEnabled, features.teamsEnabled, user?.role]);

    const toggleFavorite = useCallback((id: string) => {
        setFavoriteIds((current) => {
            const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
            try {
                window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
            } catch {
                // ignore storage errors
            }
            return next;
        });
    }, []);

    const preloadCanvas = useCallback(() => {
        void loadCanvasProjectPage().catch(() => undefined);
    }, []);

    const handleCreateFreeCanvas = useCallback(() => {
        setMobileRailOpen(false);
        if (!user) {
            navigate(`/login?next=${encodeURIComponent("/canvas?mode=new")}`);
            return;
        }
        if (creatingCanvasRef.current) return;
        creatingCanvasRef.current = true;
        trackSiteTrafficAction("new_canvas");
        const id = useCanvasStore.getState().createDraftProject(`自由画布 ${canvasProjectsCount + 1}`);
        preloadCanvas();
        navigate(`/canvas/${id}`, { state: canvasDraftNavigationState(id) });
        window.setTimeout(() => {
            creatingCanvasRef.current = false;
        }, 600);
    }, [canvasProjectsCount, navigate, preloadCanvas, user]);

    const runCloneAndNavigate = useCallback(
        async (workId: string) => {
            if (!workId || cloningWorkId) return;
            setCloningWorkId(workId);
            preloadCanvas();
            try {
                const cloned = await cloneHomeWork(workId);
                navigate(`/canvas/${encodeURIComponent(cloned.projectId)}`);
            } catch (error) {
                message.error(error instanceof Error ? error.message : "打开可编辑画布失败，请稍后重试");
            } finally {
                setCloningWorkId("");
            }
        },
        [cloningWorkId, message, navigate, preloadCanvas],
    );

    const handleOpenEditableCanvas = useCallback(
        (item: PublicHomeWork) => {
            if (!item.hasCanvas) {
                message.info("该精选作品暂未关联可编辑画布");
                return;
            }
            if (!user) {
                const nextTarget = `/?cloneWork=${encodeURIComponent(item.id)}`;
                navigate(`/login?next=${encodeURIComponent(nextTarget)}`);
                return;
            }
            void runCloneAndNavigate(item.id);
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
        const track = categoryTrackRef.current;
        if (!track) return;
        track.scrollBy({ left: direction * 220, behavior: "smooth" });
    }, []);

    const showRailTooltip = useCallback((label: string, target: HTMLElement) => {
        const rect = target.getBoundingClientRect();
        setTooltip({
            label,
            top: rect.top + rect.height / 2,
            left: rect.right + 10,
        });
    }, []);

    const hideRailTooltip = useCallback(() => {
        setTooltip(null);
    }, []);

    const resetFilters = useCallback(() => {
        setActiveCategory("全部");
        setFavoritesOnly(false);
        setSearchQuery("");
    }, []);

    const hasActiveFilters = favoritesOnly || activeCategory !== "全部" || searchQuery.trim().length > 0;
    const isAdmin = user?.role === "admin";

    return (
        <div className="yc-home-shell">
            {mobileRailOpen ? (
                <button
                    type="button"
                    className="yc-home-mobile-scrim"
                    aria-label="关闭侧边导航"
                    onClick={() => setMobileRailOpen(false)}
                />
            ) : null}

            <aside className={`yc-home-rail${mobileRailOpen ? " is-mobile-open" : ""}`} aria-label="主导航">
                <Link
                    to="/"
                    className="yc-home-rail-brand"
                    aria-label={brandName}
                    onMouseEnter={(event) => showRailTooltip(brandName, event.currentTarget)}
                    onMouseLeave={hideRailTooltip}
                    onClick={() => setMobileRailOpen(false)}
                >
                    <BrandLogoFrame
                        theme="dark"
                        className="yc-home-rail-brand-frame"
                        logoClassName="yc-home-rail-brand-logo"
                        alt={brandName}
                        fallback={<InfinityIcon className="size-4" aria-hidden="true" />}
                    />
                </Link>

                <button
                    type="button"
                    className="yc-home-rail-create"
                    aria-label="新建自由画布"
                    onPointerEnter={preloadCanvas}
                    onMouseEnter={(event) => showRailTooltip("新建自由画布", event.currentTarget)}
                    onMouseLeave={hideRailTooltip}
                    onFocus={(event) => showRailTooltip("新建自由画布", event.currentTarget)}
                    onBlur={hideRailTooltip}
                    onClick={handleCreateFreeCanvas}
                >
                    <Plus aria-hidden="true" />
                </button>

                <nav className="yc-home-rail-nav" aria-label="工作区快捷入口">
                    {railNavItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <Link
                                key={item.id}
                                to={item.to}
                                className={`yc-home-rail-item${item.active ? " is-active" : ""}`}
                                aria-label={item.label}
                                aria-current={item.active ? "page" : undefined}
                                onPointerEnter={() => preloadWorkspaceRoute(item.to)}
                                onMouseEnter={(event) => showRailTooltip(item.label, event.currentTarget)}
                                onMouseLeave={hideRailTooltip}
                                onFocus={(event) => showRailTooltip(item.label, event.currentTarget)}
                                onBlur={hideRailTooltip}
                                onClick={() => setMobileRailOpen(false)}
                            >
                                <Icon aria-hidden="true" />
                            </Link>
                        );
                    })}
                </nav>

                <div className="yc-home-rail-footer">
                    {user ? (
                        <Link
                            to="/settings"
                            className="yc-home-rail-avatar-btn"
                            aria-label={user.displayName || user.username}
                            onMouseEnter={(event) => showRailTooltip(user.displayName || user.username, event.currentTarget)}
                            onMouseLeave={hideRailTooltip}
                            onClick={() => setMobileRailOpen(false)}
                        >
                            <UserAvatar user={user} className="yc-home-rail-avatar" />
                        </Link>
                    ) : (
                        <Link
                            to={`/login?next=${encodeURIComponent("/")}`}
                            className="yc-home-rail-avatar-btn"
                            aria-label="登录 / 注册"
                            onMouseEnter={(event) => showRailTooltip("登录 / 注册", event.currentTarget)}
                            onMouseLeave={hideRailTooltip}
                            onClick={() => setMobileRailOpen(false)}
                        >
                            <LogIn className="size-4" aria-hidden="true" />
                        </Link>
                    )}
                </div>
            </aside>

            {tooltip ? (
                <div className="yc-home-rail-tooltip" role="tooltip" style={{ top: tooltip.top, left: tooltip.left }}>
                    {tooltip.label}
                </div>
            ) : null}

            <div className="yc-home-main-column">
                <header className="yc-home-topbar">
                    <div className="yc-home-topbar-left">
                        <button
                            type="button"
                            className="yc-home-mobile-menu-btn"
                            aria-label="打开导航菜单"
                            onClick={() => setMobileRailOpen((open) => !open)}
                        >
                            <Menu className="size-4" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="yc-home-topbar-right">
                        {isAdmin ? (
                            <Link to="/admin/home-works" className="yc-home-top-pill">
                                <LayoutGrid aria-hidden="true" />
                                <span>精选管理</span>
                            </Link>
                        ) : null}

                        {user ? (
                            <Link to="/settings" className="yc-home-account-pill" aria-label="个人设置">
                                <UserAvatar user={user} className="yc-home-account-pill-avatar" />
                                <span className="yc-home-account-pill-name">{user.displayName || user.username}</span>
                            </Link>
                        ) : (
                            <Link to={`/login?next=${encodeURIComponent("/")}`} className="yc-home-top-pill is-primary">
                                <LogIn aria-hidden="true" />
                                <span>登录 / 注册</span>
                            </Link>
                        )}
                    </div>
                </header>

                <main
                    ref={scrollRef}
                    className="yc-home-scroll"
                    onScroll={(event) => setShowScrollTop(event.currentTarget.scrollTop > 520)}
                >
                    <div className="yc-home-content">
                        <section className="yc-tv-section" aria-labelledby="yc-tv-show-title">
                            <div className="yc-tv-toolbar">
                                <div className="yc-tv-heading-row">
                                    <h1 id="yc-tv-show-title" className="yc-tv-heading">
                                        TV Show
                                    </h1>
                                </div>

                                <div className="yc-tv-controls">
                                    <button
                                        type="button"
                                        className="yc-tv-fav-toggle"
                                        aria-pressed={favoritesOnly}
                                        onClick={() => setFavoritesOnly((prev) => !prev)}
                                    >
                                        <Heart fill={favoritesOnly ? "currentColor" : "none"} aria-hidden="true" />
                                        <span>收藏</span>
                                    </button>

                                    <div className="yc-tv-cat-shell">
                                        <button
                                            type="button"
                                            className="yc-tv-cat-arrow"
                                            aria-label="向左滚动分类"
                                            onClick={() => scrollCategoryTrack(-1)}
                                        >
                                            <ChevronLeft aria-hidden="true" />
                                        </button>

                                        <div ref={categoryTrackRef} className="yc-tv-cat-track" role="tablist" aria-label="作品分类">
                                            {categories.map((category) => {
                                                const active = activeCategory === category;
                                                return (
                                                    <button
                                                        key={category}
                                                        type="button"
                                                        role="tab"
                                                        aria-selected={active}
                                                        className={`yc-tv-cat-pill${active ? " is-active" : ""}`}
                                                        onClick={() => setActiveCategory(category)}
                                                    >
                                                        {category}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <button
                                            type="button"
                                            className="yc-tv-cat-arrow"
                                            aria-label="向右滚动分类"
                                            onClick={() => scrollCategoryTrack(1)}
                                        >
                                            <ChevronRight aria-hidden="true" />
                                        </button>
                                    </div>

                                    <label className="yc-tv-search">
                                        <input
                                            type="search"
                                            value={searchQuery}
                                            placeholder="请输入搜索内容"
                                            aria-label="搜索精选作品"
                                            onChange={(event) => setSearchQuery(event.target.value)}
                                        />
                                        <span className="yc-tv-search-actions">
                                            {searchQuery ? (
                                                <button
                                                    type="button"
                                                    className="yc-tv-search-clear"
                                                    aria-label="清空搜索"
                                                    onClick={() => setSearchQuery("")}
                                                >
                                                    <X aria-hidden="true" />
                                                </button>
                                            ) : null}
                                            <span className="yc-tv-search-icon" aria-hidden="true">
                                                <Search />
                                            </span>
                                        </span>
                                    </label>
                                </div>
                            </div>

                            {worksQuery.isLoading ? (
                                <div className="yc-tv-grid" aria-busy="true" aria-label="正在加载精选作品">
                                    {Array.from({ length: 8 }).map((_, index) => (
                                        <div key={index} className="yc-tv-skeleton-card">
                                            <div className="yc-tv-skeleton-media" />
                                            <div className="yc-tv-skeleton-line is-short" />
                                            <div className="yc-tv-skeleton-line is-title" />
                                            <div className="yc-tv-skeleton-line is-desc" />
                                        </div>
                                    ))}
                                </div>
                            ) : worksQuery.isError ? (
                                <div className="yc-tv-state-panel" role="alert">
                                    <span className="yc-tv-state-icon" aria-hidden="true">
                                        <AlertCircle />
                                    </span>
                                    <p className="yc-tv-state-title">精选作品加载失败</p>
                                    <p className="yc-tv-state-desc">
                                        {worksQuery.error instanceof Error ? worksQuery.error.message : "网络连接异常，请稍后重试。"}
                                    </p>
                                    <div className="yc-tv-state-actions">
                                        <button
                                            type="button"
                                            className="yc-tv-state-btn is-primary"
                                            onClick={() => void worksQuery.refetch()}
                                        >
                                            <RefreshCw aria-hidden="true" />
                                            <span>重新加载</span>
                                        </button>
                                    </div>
                                </div>
                            ) : allWorks.length === 0 ? (
                                <div className="yc-tv-state-panel">
                                    <span className="yc-tv-state-icon" aria-hidden="true">
                                        <Sparkles />
                                    </span>
                                    <p className="yc-tv-state-title">暂未精选首页作品</p>
                                    <p className="yc-tv-state-desc">
                                        {isAdmin
                                            ? "前往管理后台挑选平台优秀画布项目，一键上架到首页 TV Show 供所有创作者打开复用。"
                                            : "目前还没有上架的精选画布，你可以先新建自由画布或浏览 AI 视频模板开始创作。"}
                                    </p>
                                    <div className="yc-tv-state-actions">
                                        {isAdmin ? (
                                            <Link to="/admin/home-works" className="yc-tv-state-btn is-primary">
                                                <LayoutGrid aria-hidden="true" />
                                                <span>去后台精选画布作品</span>
                                            </Link>
                                        ) : null}
                                        <button
                                            type="button"
                                            className={`yc-tv-state-btn${!isAdmin ? " is-primary" : ""}`}
                                            onClick={handleCreateFreeCanvas}
                                        >
                                            <Plus aria-hidden="true" />
                                            <span>新建自由画布</span>
                                        </button>
                                        <Link to="/ai-video-templates" className="yc-tv-state-btn">
                                            <Film aria-hidden="true" />
                                            <span>浏览 AI 视频模板</span>
                                        </Link>
                                    </div>
                                </div>
                            ) : filteredWorks.length === 0 ? (
                                <div className="yc-tv-state-panel">
                                    <span className="yc-tv-state-icon" aria-hidden="true">
                                        <Search />
                                    </span>
                                    <p className="yc-tv-state-title">未找到匹配作品</p>
                                    <p className="yc-tv-state-desc">
                                        {favoritesOnly
                                            ? "你的收藏列表里暂时没有符合当前条件的作品。"
                                            : "试试更换分类标签或清空搜索关键词。"}
                                    </p>
                                    {hasActiveFilters ? (
                                        <div className="yc-tv-state-actions">
                                            <button
                                                type="button"
                                                className="yc-tv-state-btn is-primary"
                                                onClick={resetFilters}
                                            >
                                                <span>查看全部</span>
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            ) : (
                                <div className="yc-tv-grid">
                                    {filteredWorks.map((item) => (
                                        <TVWorkCard
                                            key={item.id}
                                            item={item}
                                            favorited={favoriteIds.includes(item.id)}
                                            cloning={cloningWorkId === item.id}
                                            reducedMotion={reducedMotion}
                                            onToggleFavorite={toggleFavorite}
                                            onOpenEditableCanvas={handleOpenEditableCanvas}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                </main>
            </div>

            <button
                type="button"
                className={`yc-home-scroll-top${showScrollTop ? " is-visible" : ""}`}
                aria-label="返回顶部"
                onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
            >
                <ChevronUp aria-hidden="true" />
            </button>
        </div>
    );
}
