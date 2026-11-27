import { memo, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router";
import type { AIVideoTemplateCard } from "@/types/ai-video-template";
import { prefetchAIVideoTemplate } from "@/services/api/ai-video-templates";
import { usePreview } from "./use-preview";
import { formatCount, heatStageLabel, parseAspectRatio } from "../utils";

type TrendingRowProps = {
    items: AIVideoTemplateCard[];
};

export const TrendingRow = memo(function TrendingRow({ items }: TrendingRowProps) {
    const listRef = useRef<HTMLOListElement>(null);

    if (items.length === 0) return null;
    const showStage = new Set(items.map((item) => item.heatStage)).size > 1;

    return (
        <section className="aivt-trending" aria-labelledby="aivt-trending-title">
            <div className="aivt-section-head">
                <h2 id="aivt-trending-title" className="aivt-serif aivt-trending-title">
                    本周热榜
                </h2>
                <div className="aivt-strip-controls">
                    <p className="aivt-section-note">按热度与播放量精选 · 悬停预览动态效果</p>
                    <button
                        type="button"
                        className="aivt-strip-btn"
                        aria-label="向左滚动热榜"
                        onClick={() => listRef.current?.scrollBy({ left: -400, behavior: "smooth" })}
                    >
                        <ChevronLeft aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className="aivt-strip-btn"
                        aria-label="向右滚动热榜"
                        onClick={() => listRef.current?.scrollBy({ left: 400, behavior: "smooth" })}
                    >
                        <ChevronRight aria-hidden="true" />
                    </button>
                </div>
            </div>
            <ol ref={listRef} className="aivt-showcase" data-aivt-hscroll>
                {items.map((item, index) => (
                    <ShowcaseCard key={item.slug} item={item} rank={index + 1} showStage={showStage} />
                ))}
            </ol>
        </section>
    );
});

function ShowcaseCard({ item, rank, showStage }: { item: AIVideoTemplateCard; rank: number; showStage: boolean }) {
    const videoRef = usePreview(item.previewUrl);
    const href = `/ai-video-templates/${encodeURIComponent(item.slug)}`;
    const stageText = heatStageLabel(item.heatStage);
    const fillsBox = parseAspectRatio(item.aspectRatio) <= 9 / 16 + 0.06;

    return (
        <li>
            <Link
                to={href}
                className="aivt-showcase-card"
                onMouseEnter={() => prefetchAIVideoTemplate(item.slug)}
                onFocus={() => prefetchAIVideoTemplate(item.slug)}
            >
                <span className={`aivt-showcase-media${fillsBox ? " is-filled" : ""}`}>
                    {!fillsBox && <img className="aivt-card-fill" src={item.coverUrl} alt="" aria-hidden="true" decoding="async" />}
                    <img
                        className="aivt-showcase-cover"
                        src={item.coverUrl}
                        alt={item.title}
                        loading={rank <= 3 ? "eager" : "lazy"}
                        decoding="async"
                        fetchPriority={rank === 1 ? "high" : "auto"}
                    />
                    <video
                        ref={videoRef}
                        className="aivt-showcase-video"
                        data-src={item.previewUrl}
                        poster={item.coverUrl}
                        muted
                        loop
                        playsInline
                        preload="none"
                        aria-hidden="true"
                        tabIndex={-1}
                    />
                    <span className="aivt-showcase-rank aivt-serif">
                        <span className="sr-only">#</span>
                        {rank}
                    </span>
                    {showStage && stageText && <span className={`aivt-chip aivt-showcase-stage is-${item.heatStage}`}>{stageText}</span>}
                </span>
                <span className="aivt-showcase-body">
                    <span className="aivt-showcase-name">{item.title}</span>
                    <span className="aivt-showcase-plays">{formatCount(item.plays)} 播放</span>
                </span>
            </Link>
        </li>
    );
}
