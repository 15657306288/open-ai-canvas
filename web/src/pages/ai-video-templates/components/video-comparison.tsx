import { useRef, useState, type CSSProperties } from "react";

/** 以生成视频为主时钟，参考原片自动同步播放、暂停与进度拖拽。 */
export function VideoComparison({ original, result, poster }: { original: string; result: string; poster?: string }) {
    const originalRef = useRef<HTMLVideoElement>(null);
    const resultRef = useRef<HTMLVideoElement>(null);
    const [single, setSingle] = useState(false);
    const [originalSound, setOriginalSound] = useState(false);
    const [reveal, setReveal] = useState(50);

    const sync = (force = false) => {
        const source = resultRef.current;
        const target = originalRef.current;
        if (!source || !target || !target.readyState) return;
        if (force || Math.abs(target.currentTime - source.currentTime) > 0.15) {
            target.currentTime = source.currentTime;
        }
    };

    return (
        <div className={`aivt-comparison${single ? " is-single" : ""}`}>
            <div className="aivt-comparison-toolbar">
                <button type="button" className="aivt-btn-quiet" aria-pressed={single} onClick={() => setSingle(!single)}>
                    {single ? "并排对比原片" : "只看生成视频"}
                </button>
                <button type="button" className="aivt-btn-quiet" aria-pressed={originalSound} onClick={() => setOriginalSound(!originalSound)}>
                    {originalSound ? "关闭原片声音" : "开启原片声音"}
                </button>
            </div>
            <div className="aivt-comparison-pair" style={{ "--aivt-reveal": `${reveal}%` } as CSSProperties}>
                <div className="aivt-comparison-original">
                    <span>参考原片</span>
                    <video
                        ref={originalRef}
                        className="aivt-player-video"
                        src={original}
                        poster={poster}
                        muted={!originalSound}
                        loop
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={() => sync(true)}
                    />
                </div>
                <div className="aivt-comparison-result">
                    <span>AI 生成成片</span>
                    <video
                        key={result}
                        ref={resultRef}
                        className="aivt-player-video"
                        src={result}
                        controls
                        playsInline
                        muted
                        autoPlay
                        loop
                        preload="metadata"
                        onPlay={() => {
                            sync(true);
                            originalRef.current?.play().catch(() => undefined);
                        }}
                        onPause={() => originalRef.current?.pause()}
                        onSeeking={() => sync(true)}
                        onTimeUpdate={() => sync()}
                        onEnded={() => originalRef.current?.pause()}
                    />
                </div>
            </div>
            {!single && (
                <label className="aivt-comparison-slider">
                    拖动对比原片 / 成片
                    <input type="range" min="0" max="100" value={reveal} onChange={(event) => setReveal(Number(event.target.value))} />
                </label>
            )}
        </div>
    );
}
