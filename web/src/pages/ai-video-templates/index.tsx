import { useState, useEffect, useCallback, useTransition } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { AlertCircle, RefreshCw, RotateCcw } from "lucide-react";
import type { AIVideoTemplateCard, TemplateDirectoryContent } from "@/types/ai-video-template";
import { listAIVideoTemplates } from "@/services/api/ai-video-templates";
import { TrendingRow } from "./components/trending-row";
import { FilterBar, SearchField, type TemplatePeriod, type TemplateSort } from "./components/filter-bar";
import { MasonryGrid } from "./components/masonry-grid";
import { FooterQA } from "./components/footer-qa";
import { BackToTop } from "./components/back-to-top";
import { categoryLabel } from "./components/categories";
import { libraryTemplates } from "./library-templates";
import "./ai-video-templates.css";

export default function AIVideoTemplatesListPage() {
    const params = useParams<{ category?: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [, startTransition] = useTransition();

    const rawPeriod = searchParams.get("period");
    const period: TemplatePeriod = rawPeriod === "today" || rawPeriod === "week" || rawPeriod === "month" ? rawPeriod : "all";
    const activeCategory = params.category || searchParams.get("category") || "all";

    const [sort, setSort] = useState<TemplateSort>("hot");
    const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
    const [items, setItems] = useState<AIVideoTemplateCard[]>([]);
    const [trending, setTrending] = useState<AIVideoTemplateCard[]>([]);
    const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
    const [directory, setDirectory] = useState<TemplateDirectoryContent | undefined>(undefined);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loadMoreError, setLoadMoreError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);

    const handleRetry = useCallback(() => {
        setError(null);
        setLoadMoreError(false);
        setRetryCount((count) => count + 1);
    }, []);

    const handleCategoryChange = useCallback(
        (category: string) => {
            if (params.category) {
                const nextSearch = period === "all" ? "" : `?period=${period}`;
                navigate(category === "all" ? `/ai-video-templates${nextSearch}` : `/ai-video-templates/category/${encodeURIComponent(category)}${nextSearch}`);
                return;
            }
            setSearchParams((previous) => {
                const next = new URLSearchParams(previous);
                if (category === "all") next.delete("category");
                else next.set("category", category);
                return next;
            });
        },
        [navigate, params.category, period, setSearchParams],
    );

    const handlePeriodChange = useCallback(
        (value: TemplatePeriod) => {
            setSearchParams((previous) => {
                const next = new URLSearchParams(previous);
                if (value === "all") next.delete("period");
                else next.set("period", value);
                return next;
            });
        },
        [setSearchParams],
    );

    const handleResetFilters = useCallback(() => {
        setSearchQuery("");
        setSort("hot");
        if (params.category) {
            navigate("/ai-video-templates");
            return;
        }
        setSearchParams(new URLSearchParams());
    }, [navigate, params.category, setSearchParams]);

    // 主列表拉取（随分类、排序、时间范围、搜索词变化）
    useEffect(() => {
        const controller = new AbortController();
        setIsLoading(true);
        setError(null);

        void listAIVideoTemplates({ category: activeCategory, sort, period, q: searchQuery, limit: 30, locale: "zh-CN" }, controller.signal)
            .then((res) => {
                if (controller.signal.aborted) return;
                startTransition(() => {
                    setItems(res.items);
                    setNextCursor(res.nextCursor || undefined);
                    setDirectory(res.directory);
                    setIsLoading(false);
                });
            })
            .catch((err) => {
                if (controller.signal.aborted) return;
                setError(err instanceof Error ? err.message : "加载模板失败，请稍后重试");
                setIsLoading(false);
            });

        return () => controller.abort();
    }, [activeCategory, sort, period, searchQuery, retryCount]);

    // 本周热榜（独立于下方排序条件）
    useEffect(() => {
        const controller = new AbortController();
        void listAIVideoTemplates({ category: activeCategory, sort: "hot", limit: 7, locale: "zh-CN" }, controller.signal)
            .then((res) => {
                if (!controller.signal.aborted) setTrending(res.items);
            })
            .catch(() => {
                if (!controller.signal.aborted) setTrending([]);
            });
        return () => controller.abort();
    }, [activeCategory, retryCount]);

    const handleLoadMore = useCallback(() => {
        if (!nextCursor || isLoadingMore || isLoading) return;
        setIsLoadingMore(true);
        setLoadMoreError(false);

        void listAIVideoTemplates({ category: activeCategory, sort, period, q: searchQuery, cursor: nextCursor, limit: 24, locale: "zh-CN" })
            .then((res) => {
                startTransition(() => {
                    setItems((prev) => {
                        const seen = new Set(prev.map((item) => item.slug));
                        return [...prev, ...res.items.filter((item) => !seen.has(item.slug))];
                    });
                    setNextCursor(res.nextCursor || undefined);
                    setIsLoadingMore(false);
                });
            })
            .catch(() => {
                setLoadMoreError(true);
                setIsLoadingMore(false);
            });
    }, [nextCursor, isLoadingMore, isLoading, activeCategory, sort, period, searchQuery]);

    useEffect(() => {
        document.querySelector(".aivt-page-root")?.scrollTo({ top: 0 });
    }, [activeCategory]);

    const currentCatLabel = activeCategory !== "all" ? categoryLabel(activeCategory) : "";
    const title = directory?.title || (currentCatLabel ? `${currentCatLabel} · AI 视频模板` : "AI 视频模板");
    const intro = directory?.intro || "挑选热门镜头模板，上传商品或人像照片，一键复用同款运镜与节奏生成高质量短视频。";
    const showTrending = !searchQuery && trending.length >= 3;
    const hasActiveFilters = Boolean(searchQuery || activeCategory !== "all" || period !== "all" || sort !== "hot");
    const empty = !isLoading && !error && items.length === 0;

    return (
        <div className="aivt-page-root aivt-list-page">
            <div className="aivt-shell">
                <header className="aivt-list-head">
                    <p className="aivt-eyebrow">AI VIDEO TEMPLATES</p>
                    <h1 className="aivt-serif aivt-h1">{title}</h1>
                    <p className="aivt-lede">{intro}</p>
                    <SearchField searchQuery={searchQuery} onSearchChange={setSearchQuery} />
                </header>

                {showTrending && <TrendingRow items={trending} />}

                <section className="aivt-library" aria-label="全部视频模板">
                    <FilterBar
                        activeCategory={activeCategory}
                        onCategoryChange={handleCategoryChange}
                        sort={sort}
                        onSortChange={setSort}
                        period={period}
                        onPeriodChange={handlePeriodChange}
                    />

                    {error && items.length === 0 ? (
                        <div className="aivt-state" role="alert">
                            <AlertCircle aria-hidden="true" />
                            <p>{error}</p>
                            <button type="button" className="aivt-btn-quiet" onClick={handleRetry}>
                                <RefreshCw aria-hidden="true" />
                                <span>重新加载</span>
                            </button>
                        </div>
                    ) : empty ? (
                        <div className="aivt-state">
                            <p>{searchQuery ? `没有找到与「${searchQuery}」相关的视频模板` : "当前筛选条件下暂无可用模板"}</p>
                            {hasActiveFilters && (
                                <button type="button" className="aivt-btn-quiet" onClick={handleResetFilters}>
                                    <RotateCcw aria-hidden="true" />
                                    <span>重置全部筛选</span>
                                </button>
                            )}
                        </div>
                    ) : (
                        <MasonryGrid
                            items={libraryTemplates(items, trending, showTrending && activeCategory === "all" && period === "all" && sort === "hot")}
                            isLoading={isLoading || isLoadingMore}
                            hasMore={Boolean(nextCursor)}
                            onLoadMore={handleLoadMore}
                        />
                    )}

                    {loadMoreError && (
                        <div className="aivt-state is-inline">
                            <button type="button" className="aivt-btn-quiet" onClick={handleLoadMore}>
                                <RefreshCw aria-hidden="true" />
                                <span>加载更多失败，点击重试</span>
                            </button>
                        </div>
                    )}
                </section>

                <FooterQA faq={directory?.faq} />
            </div>
            <BackToTop />
        </div>
    );
}
