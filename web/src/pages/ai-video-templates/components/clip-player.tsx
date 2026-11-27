import { useState, useRef, useEffect, memo } from "react";
import { Link } from "react-router";
import { Volume2, VolumeX, Download, RefreshCw, FolderOpen, Bookmark, Check, AlertCircle, Loader2, CreditCard } from "lucide-react";
import { openWorkspaceWallet } from "@/lib/workspace-wallet";
import type { AIVideoTemplateClip } from "@/types/ai-video-template";
import { isGenerationWorking, type GenerationPhase, type GenerationErrorState } from "./generation-types";
import { formatClipLength, formatTemplateDate, sortTemplateClips } from "../utils";
import { ClipThumbnail } from "./clip-thumbnail";
import { VideoComparison } from "./video-comparison";

type ClipPlayerProps = {
    clips: AIVideoTemplateClip[];
    activeClip: AIVideoTemplateClip;
    onSelectClip: (clip: AIVideoTemplateClip) => void;
    resultVideoUrl?: string | null;
    generationPhase?: GenerationPhase;
    generationProgress?: number;
    generationError?: GenerationErrorState | null;
    onMakeAgain?: () => void;
    onRetry?: () => void;
    onSaveToLibrary?: () => void;
    isSaved?: boolean;
    templateTitle?: string;
    attribution?: string;
    attributionUrl?: string;
};

function phaseLabel(phase: GenerationPhase) {
    if (phase === "uploading") return "正在上传参考图…";
    if (phase === "quoting") return "正在确认积分报价…";
    if (phase === "queued") return "任务排队中，即将开始生成…";
    return "AI 正在生成同款视频…";
}

export const ClipPlayer = memo(function ClipPlayer({
    clips,
    activeClip,
    onSelectClip,
    resultVideoUrl,
    generationPhase = "idle",
    generationProgress = 0,
    generationError,
    onMakeAgain,
    onRetry,
    onSaveToLibrary,
    isSaved = false,
    templateTitle = "video",
    attribution,
    attributionUrl,
}: ClipPlayerProps) {
    const [clipSort, setClipSort] = useState<"new" | "plays">("plays");
    const videoRef = useRef<HTMLVideoElement>(null);
    const [isMuted, setIsMuted] = useState(true);

    const hasResult = Boolean(resultVideoUrl && generationPhase === "done");
    const isWorking = isGenerationWorking(generationPhase);
    const hasError = generationPhase === "failed" && Boolean(generationError);

    const src = activeClip.fullUrl || activeClip.previewUrl;
    const ratio = activeClip.width > 0 && activeClip.height > 0 ? activeClip.width / activeClip.height : 9 / 16;
    const offRatio = Math.abs(ratio - 9 / 16) > 0.03;

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        video.play().catch(() => undefined);
    }, [src]);

    const [stripReady, setStripReady] = useState(false);
    useEffect(() => {
        if (stripReady) return;
        const video = videoRef.current;
        const ready = () => setStripReady(true);
        const timer = window.setTimeout(ready, 1200);
        if (video && video.readyState >= 3) ready();
        video?.addEventListener("canplay", ready, { once: true });
        return () => {
            window.clearTimeout(timer);
            video?.removeEventListener("canplay", ready);
        };
    }, [stripReady, src]);

    const toggleSound = () => {
        const video = videoRef.current;
        if (!video) return;
        video.muted = !video.muted;
        setIsMuted(video.muted);
        if (!video.muted) video.play().catch(() => undefined);
    };

    const togglePlay = () => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) video.play().catch(() => undefined);
        else video.pause();
    };

    const downloadName = `${
        templateTitle
            .toLowerCase()
            .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, "-")
            .replace(/^-|-$/g, "") || "video"
    }-ai.mp4`;

    return (
        <div className="aivt-player">
            {hasResult ? (
                <VideoComparison original={activeClip.fullUrl || activeClip.previewUrl} result={resultVideoUrl!} poster={activeClip.coverUrl} />
            ) : (
                <div className="aivt-player-frame">
                    {offRatio && activeClip.coverUrl && <img className="aivt-player-fill" src={activeClip.coverUrl} alt="" aria-hidden="true" />}
                    <video
                        key={src}
                        ref={videoRef}
                        className="aivt-player-video"
                        src={src}
                        poster={activeClip.coverUrl}
                        loop
                        muted={isMuted}
                        autoPlay
                        playsInline
                        preload="metadata"
                        onClick={togglePlay}
                    />

                    <div className="aivt-player-top">
                        <div className="aivt-view-toggle">
                            <span className="is-active">参考原片</span>
                        </div>
                    </div>

                    {!isWorking && !hasError && (
                        <button type="button" onClick={toggleSound} className="aivt-sound-pill" aria-label={isMuted ? "点击开启声音" : "点击静音"}>
                            {isMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
                            <span>{isMuted ? "点击开启声音" : "点击静音"}</span>
                        </button>
                    )}

                    {isWorking && (
                        <div className="aivt-player-overlay" role="status" aria-live="polite">
                            <Loader2 className="aivt-spin" aria-hidden="true" />
                            <p className="aivt-overlay-title">{phaseLabel(generationPhase)}</p>
                            <div className="aivt-progress" aria-hidden="true">
                                <span
                                    style={{ width: generationProgress > 0 ? `${Math.min(100, generationProgress)}%` : undefined }}
                                    className={generationProgress > 0 ? undefined : "is-indeterminate"}
                                />
                            </div>
                            {generationProgress > 0 && <span className="aivt-overlay-note">{Math.round(generationProgress)}%</span>}
                        </div>
                    )}

                    {hasError && generationError && (
                        <div className="aivt-player-overlay" role="alert">
                            <AlertCircle aria-hidden="true" />
                            <p className="aivt-overlay-title">{generationError.title || "视频生成失败"}</p>
                            <p className="aivt-overlay-note">{generationError.message}</p>
                            <div className="aivt-overlay-actions">
                                {generationError.isInsufficientCredits ? (
                                    <button type="button" onClick={() => openWorkspaceWallet({ tab: "topup", category: "credits" })} className="aivt-btn-light">
                                        <CreditCard aria-hidden="true" />
                                        <span>获取积分</span>
                                    </button>
                                ) : generationError.canRetry !== false && onRetry ? (
                                    <button type="button" onClick={onRetry} className="aivt-btn-light">
                                        <RefreshCw aria-hidden="true" />
                                        <span>重试生成</span>
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {hasResult && (
                <div className="aivt-result-actions">
                    <a className="aivt-btn-quiet" href={resultVideoUrl!} download={downloadName} target="_blank" rel="noopener noreferrer">
                        <Download aria-hidden="true" />
                        <span>下载视频</span>
                    </a>
                    {onSaveToLibrary && (
                        <button type="button" onClick={onSaveToLibrary} disabled={isSaved} className="aivt-btn-quiet">
                            {isSaved ? <Check aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
                            <span>{isSaved ? "已保存到资产库" : "保存到资产库"}</span>
                        </button>
                    )}
                    <Link to="/assets" className="aivt-btn-quiet">
                        <FolderOpen aria-hidden="true" />
                        <span>查看资产库</span>
                    </Link>
                    {onMakeAgain && (
                        <button type="button" onClick={onMakeAgain} className="aivt-btn-quiet">
                            <RefreshCw aria-hidden="true" />
                            <span>再做一个</span>
                        </button>
                    )}
                </div>
            )}

            {attribution && (
                <p className="aivt-attribution">
                    <span>参考素材署名：{attribution}</span>
                    {attributionUrl && (
                        <>
                            {" · "}
                            <a href={attributionUrl} target="_blank" rel="noopener noreferrer">
                                查看许可与来源
                            </a>
                        </>
                    )}
                </p>
            )}

            {clips.length > 1 && (
                <div className="aivt-clips">
                    <div className="aivt-clips-heading">
                        <p className="aivt-clips-label">
                            参考片段 <span>{clips.length}</span>
                        </p>
                        <label className="aivt-sort">
                            <span className="sr-only">参考片段排序</span>
                            <select value={clipSort} onChange={(event) => setClipSort(event.target.value as "new" | "plays")}>
                                <option value="plays">最热</option>
                                <option value="new">最新</option>
                            </select>
                        </label>
                    </div>
                    <div className="aivt-clips-track" data-aivt-hscroll>
                        {sortTemplateClips(clips, clipSort).map((clip, index) => {
                            const active = clip.id === activeClip.id;
                            const length = formatClipLength(clip.durationMs);
                            const label = `镜头 ${index + 1}`;
                            return (
                                <button
                                    key={clip.id}
                                    type="button"
                                    className={`aivt-clip${active ? " is-active" : ""}`}
                                    aria-pressed={active}
                                    aria-label={length ? `${label} · ${length}` : label}
                                    onClick={() => onSelectClip(clip)}
                                >
                                    <ClipThumbnail clip={clip} deferred={!(stripReady || active)} />
                                    <span>
                                        {length}
                                        {clip.uploadDate && formatTemplateDate(clip.uploadDate) && <time dateTime={clip.uploadDate}>{formatTemplateDate(clip.uploadDate)}</time>}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
});
