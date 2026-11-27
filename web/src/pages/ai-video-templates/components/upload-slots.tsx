import { useRef, useState, memo } from "react";
import { ImagePlus, X, RefreshCw, Loader2, AlertCircle } from "lucide-react";
import type { AIVideoTemplateSlot, UploadSlotState } from "@/types/ai-video-template";

type UploadSlotsProps = {
    replacement?: string;
    slots: AIVideoTemplateSlot[];
    slotStates: Record<number, UploadSlotState>;
    onPickFile: (index: number, file: File) => void;
    onRemovePhoto: (index: number) => void;
    attention?: boolean;
};

const DEFAULT_SLOT: AIVideoTemplateSlot = { name: "image1", label: "主体照片", kind: "image", required: true };

const REPLACEMENT_PHOTO_LABELS: Record<string, string> = {
    person: "人物照片",
    product: "商品照片",
    pet: "宠物照片",
    background: "背景场景照片",
    person_background: "人物 / 场景照片",
};

const SLOT_LABEL_KEYS: Record<string, string> = {
    "aiVideoTemplates.replacePhoto.person": "人物照片",
    "aiVideoTemplates.replacePhoto.product": "商品照片",
    "aiVideoTemplates.replacePhoto.pet": "宠物照片",
    "aiVideoTemplates.replacePhoto.background": "背景场景照片",
    "aiVideoTemplates.slots.photoN": "参考照片",
};

export function effectiveSlots(slots: AIVideoTemplateSlot[], replacement = "product") {
    const base = slots.length > 0 ? slots : [DEFAULT_SLOT];
    if (replacement === "background") {
        return [{ ...DEFAULT_SLOT, name: "place", label: "背景场景照片" }];
    }
    if (replacement === "person_background") {
        return [...base, { ...DEFAULT_SLOT, name: "place", label: "背景场景照片" }];
    }
    return base;
}

export const UploadSlots = memo(function UploadSlots({ replacement = "product", slots, slotStates, onPickFile, onRemovePhoto, attention = false }: UploadSlotsProps) {
    const all = effectiveSlots(slots, replacement);
    const subjectCount = replacement === "person_background" ? all.length - 1 : all.length;

    const list = all.map((slot, index) => {
        const isPlace = replacement === "person_background" && index === subjectCount;
        const keyedLabel = slot.labelKey ? SLOT_LABEL_KEYS[slot.labelKey] : undefined;
        const baseLabel = isPlace
            ? "背景场景照片"
            : slot.label?.trim() || keyedLabel || REPLACEMENT_PHOTO_LABELS[replacement === "person_background" ? "person" : replacement] || "参考照片";
        const ordinal = !isPlace && subjectCount > 1 && (!keyedLabel || slot.labelKey === "aiVideoTemplates.slots.photoN") ? index + 1 : undefined;
        return {
            ...slot,
            resolvedLabel: ordinal ? `${baseLabel} ${ordinal}` : baseLabel,
        };
    });

    return (
        <div className={`aivt-drops is-${Math.min(list.length, 3)}`} data-attention={attention || undefined}>
            {list.map((slot, index) => (
                <DropTile
                    key={slot.name || index}
                    label={slot.resolvedLabel}
                    required={slot.required}
                    state={slotStates[index]}
                    onPick={(file) => onPickFile(index, file)}
                    onRemove={() => onRemovePhoto(index)}
                />
            ))}
        </div>
    );
});

function DropTile({
    label,
    required,
    state,
    onPick,
    onRemove,
}: {
    label: string;
    required: boolean;
    state?: UploadSlotState;
    onPick: (file: File) => void;
    onRemove: () => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);

    const hasPhoto = Boolean(state?.previewUrl);
    const uploading = state?.status === "uploading";
    const failed = state?.status === "error";

    const take = (file?: File | null) => {
        if (file && file.type.startsWith("image/")) onPick(file);
    };

    return (
        <div
            className={`aivt-drop${hasPhoto ? " has-photo" : ""}${dragging ? " is-dragging" : ""}${failed ? " is-error" : ""}`}
            onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                take(event.dataTransfer.files?.[0]);
            }}
        >
            <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                className="aivt-drop-input"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                    take(event.target.files?.[0]);
                    event.target.value = "";
                }}
            />
            {hasPhoto && state ? (
                <>
                    <img className="aivt-drop-photo" src={state.previewUrl} alt={label} />
                    <span className="aivt-drop-tag">{label}</span>
                    {uploading && (
                        <span className="aivt-drop-status" role="status">
                            <Loader2 className="aivt-spin" aria-hidden="true" />
                            {state.progress > 0 && <span>{state.progress}%</span>}
                        </span>
                    )}
                    {failed && (
                        <span className="aivt-drop-status is-error" role="alert" title={state.error}>
                            <AlertCircle aria-hidden="true" />
                            <span>上传失败，请重试</span>
                        </span>
                    )}
                    <span className="aivt-drop-actions">
                        <button type="button" onClick={() => inputRef.current?.click()} aria-label={`更换照片 · ${label}`} title="更换照片">
                            <RefreshCw aria-hidden="true" />
                        </button>
                        <button type="button" onClick={onRemove} aria-label={`移除照片 · ${label}`} title="移除">
                            <X aria-hidden="true" />
                        </button>
                    </span>
                </>
            ) : (
                <button type="button" className="aivt-drop-empty" onClick={() => inputRef.current?.click()}>
                    <ImagePlus aria-hidden="true" />
                    <span className="aivt-drop-label">
                        {label}
                        {!required ? "（选填）" : ""}
                    </span>
                    <span className="aivt-drop-hint">点击或拖拽上传 JPG / PNG / WEBP</span>
                </button>
            )}
        </div>
    );
}
