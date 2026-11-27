import { useCallback, memo } from "react";
import { Link } from "react-router";
import type { AIVideoTemplateCard } from "@/types/ai-video-template";
import { prefetchAIVideoTemplate } from "@/services/api/ai-video-templates";
import { usePreview } from "./use-preview";
import { formatCount, heatStageLabel, parseAspectRatio } from "../utils";

type TemplateCardProps = {
    template: AIVideoTemplateCard;
    priority?: boolean;
    compact?: boolean;
};

/**
 * 9:16 视觉模板卡片：竖屏视频铺满画幅，横屏/方图自动在柔焦底图之上完整展示，
 * 悬停或聚焦时自动播放静音预览视频并预加载详情。
 */
export const TemplateCard = memo(function TemplateCard({ template, priority = false, compact = false }: TemplateCardProps) {
    const videoRef = usePreview(template.previewUrl);
    const detailHref = `/ai-video-templates/${encodeURIComponent(template.slug)}`;

    const handleEnter = useCallback(() => {
        prefetchAIVideoTemplate(template.slug);
    }, [template.slug]);

    const ratio = parseAspectRatio(template.aspectRatio);
    const fillsBox = ratio <= 9 / 16 + 0.06;
    const chip = template.heatStage === "rising" ? heatStageLabel("rising") : template.newToday ? "今日上新" : "";

    return (
        <Link to={detailHref} className="aivt-card" data-slug={template.slug} onMouseEnter={handleEnter} onFocus={handleEnter}>
            <span className={`aivt-card-media${fillsBox ? " is-filled" : ""}`}>
                {!fillsBox && <img className="aivt-card-fill" src={template.coverUrl} alt="" aria-hidden="true" loading={priority ? "eager" : "lazy"} decoding="async" />}
                <img
                    className="aivt-card-poster"
                    src={template.coverUrl}
                    alt={template.title}
                    loading={priority ? "eager" : "lazy"}
                    decoding="async"
                    fetchPriority={priority ? "high" : "auto"}
                />
                <video ref={videoRef} className="aivt-card-video" poster={template.coverUrl} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} />
                {chip && <span className="aivt-chip aivt-card-chip">{chip}</span>}
                <span className="aivt-card-use" aria-hidden="true">
                    制作同款
                </span>
            </span>
            <span className="aivt-card-body">
                <h3 className="aivt-card-title">{template.title}</h3>
                <span className="aivt-card-meta">
                    <span>{formatCount(template.plays)} 播放</span>
                    {!compact && template.likes > 0 && <span>{formatCount(template.likes)} 点赞</span>}
                </span>
            </span>
        </Link>
    );
});
