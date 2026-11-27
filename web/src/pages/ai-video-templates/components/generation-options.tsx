import { useId, useState, memo } from "react";
import { ChevronDown, Check } from "lucide-react";
import type { AIVideoTemplateDetail, AIVideoTemplateOption } from "@/types/ai-video-template";

type GenerationOptionsProps = {
    models?: AIVideoTemplateDetail["models"];
    model?: string;
    onModelChange: (id: string) => void;
    mode: "face_replace" | "scene_match";
    onModeChange: (mode: "face_replace" | "scene_match") => void;
    options: AIVideoTemplateOption[];
    selectedOptionIds: string[];
    onToggleOption: (id: string) => void;
    sceneInput: string;
    onSceneInputChange: (val: string) => void;
    resolution: string;
    onResolutionChange: (res: string) => void;
};

const OPTION_LABELS: Record<string, string> = {
    "aiVideoTemplates.options.outfitMine": "保留我的穿搭",
    "aiVideoTemplates.options.outfitVideo": "复用原片穿搭",
    "aiVideoTemplates.options.keepHair": "保留原发型",
    "aiVideoTemplates.options.keepBackgroundLight": "融合原片光影",
    "aiVideoTemplates.options.cinematicMotion": "电影感运镜",
    "aiVideoTemplates.options.macroDetail": "微距质感细节",
    "aiVideoTemplates.options.studioLighting": "棚拍商业光影",
    "outfit-mine": "保留我的穿搭",
    "outfit-video": "复用原片穿搭",
    "keep-hair": "保留原发型",
    "keep-background-light": "融合原片光影",
    "cinematic-motion": "电影感运镜",
    "macro-detail": "微距质感细节",
    "studio-lighting": "棚拍商业光影",
};

function resolveOptionLabel(opt: AIVideoTemplateOption): string {
    if (opt.label?.trim()) return opt.label.trim();
    return OPTION_LABELS[opt.labelKey] || OPTION_LABELS[opt.id] || "";
}

function resolveModelLabel(item: NonNullable<AIVideoTemplateDetail["models"]>[number]): string {
    if (item.label?.trim()) return item.label.trim();
    if (item.name?.trim()) return item.name.trim();
    if (item.labelKey === "aiVideoTemplates.modelQuality") return `${item.id} · 高品质`;
    if (item.labelKey === "aiVideoTemplates.modelEconomy") return `${item.id} · 轻快版`;
    return item.id;
}

export const GenerationOptions = memo(function GenerationOptions({
    models,
    model,
    onModelChange,
    mode,
    onModeChange,
    options,
    selectedOptionIds,
    onToggleOption,
    sceneInput,
    onSceneInputChange,
    resolution,
    onResolutionChange,
}: GenerationOptionsProps) {
    const [open, setOpen] = useState(true);
    const sheetId = useId();
    const sceneId = useId();

    const visibleOptions = options
        .filter((opt) => !(mode === "scene_match" && opt.id === "keep-background-light"))
        .map((opt) => ({ opt, label: resolveOptionLabel(opt) }))
        .filter((entry) => Boolean(entry.label));

    const modelResolutions = models?.find((item) => item.id === model)?.resolutions;
    const supportedResolutions = modelResolutions && modelResolutions.length > 0 ? modelResolutions : ["720p", "480p"];

    return (
        <div className="aivt-more">
            <button type="button" className="aivt-more-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={sheetId}>
                <span>高级生成设置</span>
                <ChevronDown aria-hidden="true" />
            </button>

            <div id={sheetId} className="aivt-more-sheet" hidden={!open}>
                {models && models.length > 0 && (
                    <div className="aivt-more-row">
                        <p className="aivt-label">生成模型</p>
                        <div className="aivt-option-chips" role="group" aria-label="生成模型">
                            {models.map((item) => {
                                const active = model === item.id;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        className={`aivt-option${active ? " is-active" : ""}`}
                                        aria-pressed={active}
                                        onClick={() => onModelChange(item.id)}
                                    >
                                        {active && <Check aria-hidden="true" />}
                                        <span>{resolveModelLabel(item)}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="aivt-more-row">
                    <p className="aivt-label">融合模式</p>
                    <div className="aivt-segmented is-block" role="group" aria-label="融合模式">
                        <button
                            type="button"
                            className={mode === "face_replace" ? "is-active" : undefined}
                            aria-pressed={mode === "face_replace"}
                            onClick={() => onModeChange("face_replace")}
                        >
                            替换主体保留原景
                        </button>
                        <button
                            type="button"
                            className={mode === "scene_match" ? "is-active" : undefined}
                            aria-pressed={mode === "scene_match"}
                            onClick={() => onModeChange("scene_match")}
                        >
                            融合自定义场景
                        </button>
                    </div>
                    <p className="aivt-more-desc">
                        {mode === "face_replace"
                            ? "将你上传的商品或人物自然融入参考片的运镜与环境光影。"
                            : "保留参考片的动作与剪辑节奏，结合自定义场景重新生成氛围。"}
                    </p>
                </div>

                {mode === "scene_match" && (
                    <div className="aivt-more-row">
                        <label className="aivt-label" htmlFor={sceneId}>
                            自定义场景描述（选填）
                        </label>
                        <input
                            id={sceneId}
                            type="text"
                            value={sceneInput}
                            onChange={(event) => onSceneInputChange(event.target.value)}
                            placeholder="例如：阳光洒落的极简大理石桌面、柔焦暖调光影…"
                            className="aivt-input"
                        />
                    </div>
                )}

                {visibleOptions.length > 0 && (
                    <div className="aivt-more-row">
                        <p className="aivt-label">微调选项</p>
                        <div className="aivt-option-chips">
                            {visibleOptions.map(({ opt, label }) => {
                                const selected = selectedOptionIds.includes(opt.id);
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        className={`aivt-option${selected ? " is-active" : ""}`}
                                        aria-pressed={selected}
                                        onClick={() => onToggleOption(opt.id)}
                                    >
                                        {selected && <Check aria-hidden="true" />}
                                        <span>{label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="aivt-more-row">
                    <p className="aivt-label">输出清晰度</p>
                    <div className="aivt-segmented" role="group" aria-label="输出清晰度">
                        {supportedResolutions.map((value) => (
                            <button
                                key={value}
                                type="button"
                                className={resolution === value ? "is-active" : undefined}
                                aria-pressed={resolution === value}
                                onClick={() => onResolutionChange(value)}
                            >
                                {value}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
});
