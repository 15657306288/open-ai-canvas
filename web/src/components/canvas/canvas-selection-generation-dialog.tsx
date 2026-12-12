import { useState } from "react";
import { ImageSettingsPanel } from "@/components/image-settings-panel";
import { ModelPicker } from "@/components/model-picker";
import { AppModal } from "@/components/ui/product/app-modal";
import { VideoSettingsPanel } from "@/components/video-settings-panel";
import { canvasThemes } from "@/lib/canvas-theme";
import { defaultImageParamsForModel, resolveModelGenerationDefaults } from "@/lib/model-selection";
import { useActiveTheme } from "@/stores/canvas/use-canvas-theme-store";
import type { AiConfig } from "@/stores/use-config-store";

export type SelectionGenerationSettings = Partial<Record<"image" | "video", AiConfig>>;

type Props = {
    open: boolean;
    config: AiConfig;
    imageCount: number;
    videoCount: number;
    onClose: () => void;
    afterClose: () => void;
    onConfirm: (settings: SelectionGenerationSettings) => void;
};

export function CanvasSelectionGenerationDialog({ open, config, imageCount, videoCount, onClose, afterClose, onConfirm }: Props) {
    const theme = canvasThemes[useActiveTheme()];
    const [settings, setSettings] = useState<SelectionGenerationSettings>({});
    const changeModel = (mode: "image" | "video", model: string) => {
        const next =
            mode === "image"
                ? { ...config, ...defaultImageParamsForModel(config, model), model, imageModel: model, count: "1" }
                : { ...config, ...resolveModelGenerationDefaults(config, model, "video"), model, videoModel: model, videoArkPrivateAssetUpload: "false" };
        setSettings((current) => ({ ...current, [mode]: next }));
    };
    const changeOption = (mode: "image" | "video", key: keyof AiConfig, value: string) => {
        setSettings((current) => {
            const draft = current[mode];
            return draft ? { ...current, [mode]: { ...draft, [key]: value } } : current;
        });
    };
    const count = imageCount + videoCount;
    const groups = [
        { mode: "image", label: "图片", count: imageCount },
        { mode: "video", label: "视频", count: videoCount },
    ] as const;

    return (
        <AppModal open={open} centered title={`生成框选中的 ${count} 个节点`} width={imageCount && videoCount ? 740 : 480} okText="确认生成" cancelText="取消" onOk={() => onConfirm(settings)} onCancel={onClose} afterClose={afterClose}>
            <div className="space-y-4" data-canvas-no-zoom>
                <p className="text-sm" style={{ color: theme.node.muted }}>
                    按实际任务扣费。{videoCount ? "视频会等待首尾帧参考图生成完成。" : null}
                </p>
                <div className={`grid max-h-[56dvh] gap-4 overflow-y-auto overscroll-contain px-0.5 py-0.5 ${imageCount && videoCount ? "sm:grid-cols-2" : ""}`} data-canvas-wheel-scroll>
                    {groups
                        .filter((group) => group.count > 0)
                        .map(({ mode, label, count }) => {
                            const draft = settings[mode];
                            return (
                                <section key={mode} aria-label={`${label}生成设置`} className="min-w-0 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="text-sm font-medium">
                                            {label} · {count} 个节点
                                        </h3>
                                        {draft ? (
                                            <button type="button" className="rounded text-xs underline underline-offset-2" style={{ color: theme.node.muted }} onClick={() => setSettings((current) => ({ ...current, [mode]: undefined }))}>
                                                沿用节点设置
                                            </button>
                                        ) : null}
                                    </div>
                                    <ModelPicker
                                        config={config}
                                        capability={mode}
                                        value={draft?.model || ""}
                                        onChange={(model) => changeModel(mode, model)}
                                        placeholder="沿用节点设置 · 选择统一模型"
                                        variant="creation"
                                        fullWidth
                                        closeOnSelect
                                        showSelectedPrice={false}
                                        showOptionPrices
                                    />
                                    {draft && mode === "image" ? (
                                        <ImageSettingsPanel
                                            config={draft}
                                            onConfigChange={(key, value) => changeOption(mode, key, value)}
                                            onSizeSelection={(size, quality, resolution) =>
                                                setSettings((current) => ({
                                                    ...current,
                                                    image: {
                                                        ...draft,
                                                        size,
                                                        quality: quality || draft.quality,
                                                        imageResolution: resolution || draft.imageResolution,
                                                    },
                                                }))
                                            }
                                            theme={theme}
                                            showTitle={false}
                                            showCount={false}
                                            className="w-full space-y-3"
                                        />
                                    ) : null}
                                    {draft && mode === "video" ? <VideoSettingsPanel config={draft} onConfigChange={(key, value) => changeOption(mode, key, value)} theme={theme} showTitle={false} className="w-full space-y-3" /> : null}
                                </section>
                            );
                        })}
                </div>
            </div>
        </AppModal>
    );
}
