import { memo, useId, useMemo, useState } from "react";
import { CanvasResourceMentionTextarea } from "@/components/canvas/canvas-resource-mention-textarea";
import type { CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";
import type { AIVideoTemplateClip, AIVideoTemplatePrompt, AIVideoTemplateSlot, UploadSlotState } from "@/types/ai-video-template";

export const EXTRA_MAX = 200;

type PromptCardProps = {
    prompt: AIVideoTemplatePrompt;
    activeClip: AIVideoTemplateClip;
    slots: AIVideoTemplateSlot[];
    slotStates: Record<number, UploadSlotState>;
};

function slotIndexFor(ref: { slot?: string; token: string }, slots: AIVideoTemplateSlot[]) {
    const named = slots.findIndex((slot) => slot.name && slot.name === ref.slot);
    if (named >= 0) return named;
    const match = /(\d+)/.exec(ref.slot || ref.token);
    const index = match ? Number(match[1]) : 1;
    return Number.isFinite(index) && index > 0 ? index - 1 : 0;
}

/**
 * 复用画布 @提及 编辑器（只读模式）展示模板提示词：
 * @Video 绑定参考片段，@Image1 等绑定用户上传的对应照片槽位。
 */
export const PromptCard = memo(function PromptCard({ prompt, activeClip, slots, slotStates }: PromptCardProps) {
    const [expanded, setExpanded] = useState(false);
    const textId = useId();
    const display = prompt.displayText?.trim() || prompt.text;
    const isEnglishOnly = !prompt.displayText?.trim() && !/[\u4e00-\u9fff]/.test(display);

    const references = useMemo<CanvasResourceReference[]>(
        () =>
            (prompt.references || [])
                .filter((ref) => /^@\w+$/.test(ref.token))
                .map((ref) => {
                    const label = ref.token.slice(1);
                    if (ref.kind === "video") {
                        return {
                            id: `aivt-${label}`,
                            nodeId: "",
                            kind: "video",
                            label,
                            title: activeClip.title || label,
                            previewUrl: activeClip.coverUrl,
                            mediaUrl: activeClip.previewUrl,
                            durationMs: activeClip.durationMs,
                            active: true,
                        };
                    }
                    const index = slotIndexFor(ref, slots);
                    const slot = slots[index];
                    const slotLabel = slot?.label || (slots.length <= 1 ? "主体照片" : `照片 ${slot?.index ?? index + 1}`);
                    return {
                        id: `aivt-${label}`,
                        nodeId: "",
                        kind: "image",
                        label,
                        title: slotLabel,
                        previewUrl: slotStates[index]?.previewUrl,
                        active: true,
                    };
                }),
        [prompt.references, activeClip, slots, slotStates],
    );

    const long = display.length > 90;

    return (
        <section className="aivt-glass aivt-prompt" aria-labelledby={`${textId}-label`}>
            <p id={`${textId}-label`} className="aivt-prompt-head">
                <span className="aivt-label">模板提示词</span>
                {isEnglishOnly && <span className="aivt-prompt-note">英文生成词</span>}
            </p>
            <div id={textId} lang={isEnglishOnly ? "en" : undefined} className={`aivt-prompt-body${long && !expanded ? " is-clamped" : ""}`}>
                <CanvasResourceMentionTextarea
                    value={display}
                    references={references}
                    onChange={NOOP}
                    readOnly
                    highlightLabels
                    containerClassName="h-auto"
                    className="aivt-prompt-text"
                    style={{ color: "var(--aivt-fg-2)" }}
                    aria-label="模板提示词"
                />
            </div>
            {long && (
                <button type="button" className="aivt-link-btn" aria-expanded={expanded} aria-controls={textId} onClick={() => setExpanded((value) => !value)}>
                    {expanded ? "收起提示词" : "展开完整提示词"}
                </button>
            )}
        </section>
    );
});

const NOOP = () => undefined;

export function ExtraField({ id, value, length, onChange }: { id: string; value: string; length: number; onChange: (value: string) => void }) {
    return (
        <div className="aivt-extra">
            <div className="aivt-extra-head">
                <label htmlFor={id}>补充指令（选填）</label>
                <span aria-live="polite">
                    {length}/{EXTRA_MAX}
                </span>
            </div>
            <textarea
                id={id}
                rows={2}
                value={value}
                placeholder="例如：保持商品标签清晰可见、暖色调自然光线、微笑看向镜头…"
                onChange={(event) => onChange(Array.from(event.target.value).slice(0, EXTRA_MAX).join(""))}
            />
        </div>
    );
}
