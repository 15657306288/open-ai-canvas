import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ImagePlus, LoaderCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import type { CloudAgentFormField, CloudAgentUserQuestion } from "./canvas-cloud-agent-chat-ui";
import { getActiveUserScope } from "@/lib/user-scope";
import { saveRemoteUserDataNow } from "@/services/user-data-sync";
import { useAssetStore } from "@/stores/use-asset-store";
import { useGlobalAgentStore } from "@/stores/use-global-agent-store";
import { AssetMediaPreview } from "@/components/asset-media-preview";
import "./agent-paged-question.css";

export function questionFieldComplete(field: CloudAgentFormField, value: string | string[] | undefined) {
    if (!field.required) return true;
    return Array.isArray(value) ? value.some((item) => item.trim()) : Boolean(value?.trim() && value !== "other");
}

/** A single durable answer is sent only after every required page is complete. */
export function AgentPagedQuestion({ question, disabled, onAnswer, draftKey }: { question: CloudAgentUserQuestion; disabled?: boolean; onAnswer: (answer: string) => void; draftKey: string }) {
    const fields = question.fields || [];
    const assets = useAssetStore((state) => state.assets);
    const scope = getActiveUserScope();
    const storageKey = `meiye:question:${encodeURIComponent(scope)}:${draftKey}:${question.questionId || question.question}`;
    const [values, setValues] = useState<Record<string, string | string[]>>(() => {
        try {
            const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
            if (saved && typeof saved === "object") return saved;
        } catch {
            /* private browsing */
        }
        return Object.fromEntries(fields.map((field) => [field.id, field.defaultValue ?? (field.type === "multi_select" || field.type === "image_upload" ? [] : "")]));
    });
    const [page, setPage] = useState(0);
    const [custom, setCustom] = useState("");
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState("");
    const [addedOptions, setAddedOptions] = useState<Record<string, string[]>>(() => {
        try {
            const stored = JSON.parse(sessionStorage.getItem(storageKey + ":options") || "null");
            if (stored && typeof stored === "object") return stored;
        } catch {
            /* draft only */
        }
        return {};
    });
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState("");
    const uploadLock = useRef(false);
    const scroller = useRef<HTMLDivElement>(null);
    const panel = useRef<HTMLElement>(null);
    const [direction, setDirection] = useState(1);
    const field = fields[page];
    useEffect(() => {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(values));
            sessionStorage.setItem(storageKey + ":options", JSON.stringify(addedOptions));
        } catch {
            /* draft only */
        }
    }, [storageKey, values, addedOptions]);
    if (!field) return null;
    const blocked = disabled || uploading;
    const complete = questionFieldComplete(field, values[field.id]);
    const changePage = (next: number) => {
        if (blocked || next < 0 || next >= fields.length || next === page) return;
        setDirection(next > page ? 1 : -1);
        setPage(next);
        setCustom("");
        setEditing("");
        setAdding(false);
        setError("");
        scroller.current?.scrollTo({ top: 0 });
        if (panel.current && panel.current.getBoundingClientRect().top < 0) panel.current.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    };
    const setValue = (value: string | string[]) => setValues((current) => ({ ...current, [field.id]: value }));
    const choose = (value: string) => {
        if (field.type !== "multi_select") return setValue(value);
        setValues((current) => {
            const selected = Array.isArray(current[field.id]) ? (current[field.id] as string[]) : [];
            return { ...current, [field.id]: selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value] };
        });
    };
    const upload = async (files: File[]) => {
        if (uploadLock.current || blocked) return;
        const existing = Array.isArray(values[field.id]) ? (values[field.id] as string[]) : [];
        if (files.length + existing.length > 5) {
            setError("最多上传 5 张商品参考图");
            return;
        }
        uploadLock.current = true;
        setUploading(true);
        setError("");
        const fieldId = field.id;
        const canvas = useGlobalAgentStore.getState().canvas;
        try {
            const { uploadImage } = await import("@/services/image-storage");
            const { creationImageAsset } = await import("@/components/creation-shared/creation-assets");
            const uploads = await Promise.allSettled(files.map((file) => uploadImage(file)));
            if (scope !== getActiveUserScope()) return;
            const ids = uploads.flatMap((upload, index) => upload.status === "fulfilled"
                ? [useAssetStore.getState().addAsset(creationImageAsset({ title: files[index].name, uploaded: upload.value, metadata: { source: "agent-reference" } }))]
                : []);
            const result = { ids, failed: files.length - ids.length };
            if (scope !== getActiveUserScope()) return;
            await saveRemoteUserDataNow([]);
            if (scope !== getActiveUserScope() || (canvas && canvas.canvasId !== useGlobalAgentStore.getState().canvas?.canvasId)) return;
            if (canvas?.insertAgentImageAsset) {
                for (const id of result.ids) {
                    if (scope !== getActiveUserScope()) return;
                    const nodeId = await canvas.insertAgentImageAsset(id);
                    if (nodeId) {
                        try { sessionStorage.setItem(storageKey + ":node:" + id, nodeId); } catch { /* local draft may be unavailable */ }
                    }
                }
            }
            if (scope !== getActiveUserScope()) return;
            setValues((current) => ({ ...current, [fieldId]: [...existing, ...result.ids.map((id) => `@[asset:${id}]`)] }));
            if (result.failed) setError(`${result.failed} 张图片未上传成功，请重试`);
        } catch (cause) {
            if (scope === getActiveUserScope()) setError(cause instanceof Error ? cause.message : "上传失败，请重试");
        } finally {
            uploadLock.current = false;
            setUploading(false);
        }
    };
    const removeReference = (value: string, sources: string[]) => {
        const id = value.slice(8, -1);
        const key = storageKey + ":node:" + id;
        let nodeId: string | null = null;
        try { nodeId = sessionStorage.getItem(key); sessionStorage.removeItem(key); } catch { /* local draft may be unavailable */ }
        if (nodeId) useGlobalAgentStore.getState().canvas?.discardAgentNodes?.([nodeId]);
        setValue(sources.filter((item) => item !== value));
    };
    const submit = () => {
        if (blocked || !complete) return;
        if (page < fields.length - 1) return changePage(page + 1);
        const missing = fields.findIndex((item) => !questionFieldComplete(item, values[item.id]));
        if (missing >= 0) return changePage(missing);
        const labels = Object.fromEntries(
            fields.map((item) => {
                const value = values[item.id];
                const label = (id: string) => item.options?.find((option) => (option.id || option.label) === id)?.label || id;
                return [item.id, Array.isArray(value) ? (item.type === "image_upload" ? value.map((_, index) => `商品参考图 ${index + 1}`) : value.map(label)) : label(value || "")];
            }),
        );
        onAnswer(
            JSON.stringify({
                type: "form_answer",
                questionId: question.questionId,
                answers: values,
                displayAnswers: labels,
                fieldTitles: Object.fromEntries(fields.map((item) => [item.id, item.title])),
                skippedFields: fields.filter((item) => !questionFieldComplete({ ...item, required: true }, values[item.id])).map((item) => item.id),
            }),
        );
    };
    const raw = values[field.id];
    const options = field.options || [];
    const selectedCustom = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((value) => !options.some((option) => (option.id || option.label) === value));
    const customValues = [...new Set([...(addedOptions[field.id] || []), ...selectedCustom])];
    const updateCustom = (next: string, previous?: string) => {
        const choices = customValues.filter((value) => value !== previous);
        if (next && !options.some((option) => (option.id || option.label) === next || option.label === next)) choices.push(next);
        setAddedOptions((current) => ({ ...current, [field.id]: [...new Set(choices)] }));
        if (Array.isArray(raw)) {
            const selected = raw.filter((value) => value !== previous);
            setValue(next ? [...new Set([...selected, next])] : selected);
        } else if (next || raw === previous) {
            setValue(next);
        }
    };
    return (
        <section ref={panel} className="agent-paged-question" aria-label={question.question} data-direction={direction} data-canvas-no-zoom data-canvas-wheel-scroll>
            <header>
                <h3>{field.title}</h3>
                <nav aria-label="问题分页">
                    <button type="button" aria-label="上一项" disabled={blocked || page === 0} onClick={() => changePage(page - 1)}>
                        <ChevronLeft size={16} />
                    </button>
                    <span aria-live="polite">
                        {page + 1}/{fields.length}
                    </span>
                    <button type="button" aria-label="下一项" disabled={blocked || page === fields.length - 1} onClick={() => changePage(page + 1)}>
                        <ChevronRight size={16} />
                    </button>
                </nav>
            </header>
            <p className="agent-paged-hint">
                {field.required ? "必填" : "选填"}
                {field.type === "multi_select" ? " · 可多选" : ""}
                {field.type === "image_upload" ? " · 1–5 张，支持商品实拍、包装图和详情页截图" : ""}
            </p>
            <div className="agent-paged-body" ref={scroller} key={field.id}>
                {field.type === "text" || field.type === "textarea" ? (
                    <textarea aria-label={field.title} placeholder={field.placeholder} rows={3} maxLength={2000} disabled={blocked} value={typeof raw === "string" ? raw : ""} onChange={(event) => setValue(event.target.value)} />
                ) : field.type === "image_upload" ? (
                    <div className="agent-paged-images" tabIndex={0} data-canvas-owns-paste
                        onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
                        onDrop={(event) => { if (event.dataTransfer.files.length) { event.preventDefault(); event.stopPropagation(); void upload(Array.from(event.dataTransfer.files)); } }}
                        onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); event.stopPropagation(); void upload(Array.from(event.clipboardData.files)); } }}>
                        {(Array.isArray(raw) ? raw : []).map((value, index) => (
                            <div className="agent-paged-image" key={value}>
                                <AssetMediaPreview asset={assets.find((asset) => value === `@[asset:${asset.id}]`)} alt={`商品参考图 ${index + 1}`} className="agent-paged-thumb" fallback={<Check size={20} />} />
                                <span>参考图 {index + 1}</span>
                                <button aria-label={`移除参考图 ${index + 1}`} disabled={blocked} onClick={() => removeReference(value, raw as string[])}>
                                    <X size={13} />
                                </button>
                            </div>
                        ))}
                        {(!Array.isArray(raw) || raw.length < 5) && (
                            <label className="agent-paged-upload">
                                {uploading ? <LoaderCircle className="animate-spin" size={24} /> : <ImagePlus size={24} />}
                                <span>{uploading ? "正在上传" : "点击、拖入或粘贴"}</span>
                                <input
                                    aria-label="上传商品参考图"
                                    type="file"
                                    accept="image/*"
                                    multiple
                                    disabled={blocked}
                                    onChange={(event) => {
                                        const files = Array.from(event.target.files || []);
                                        event.target.value = "";
                                        if (files.length) void upload(files);
                                    }}
                                />
                            </label>
                        )}
                    </div>
                ) : (
                    <div className="agent-paged-options" role="group" aria-label={field.title}>
                        {[...options, ...customValues.map((value) => ({ id: value, label: value }))].map((option, index) => {
                            const id = option.id || option.label;
                            const selected = Array.isArray(raw) ? raw.includes(id) : raw === id;
                            const userOption = index >= options.length;
                            return (
                                <div className="agent-paged-option-row" key={id}>
                                    <button type="button" className={selected ? "is-selected" : ""} aria-pressed={selected} disabled={blocked} onClick={() => choose(id)}>
                                        <span className="agent-paged-marker">{selected ? <Check size={13} /> : field.type === "multi_select" ? "" : index + 1}</span>
                                        <span><strong>{option.label}</strong>{"detail" in option && option.detail ? <small>{option.detail}</small> : null}</span>
                                    </button>
                                    {userOption && <div className="agent-paged-option-actions">
                                        <button type="button" aria-label={`编辑选项 ${id}`} disabled={blocked} onClick={() => { setCustom(id); setEditing(id); setAdding(true); }}><Pencil size={14} /></button>
                                        <button type="button" aria-label={`删除选项 ${id}`} disabled={blocked} onClick={() => updateCustom("", id)}><Trash2 size={14} /></button>
                                    </div>}
                                </div>
                            );
                        })}
                    </div>
                )}
                {field.allowCustom && field.type !== "text" && field.type !== "textarea" && field.type !== "image_upload" ? (
                    adding ? (
                        <form
                            className="agent-paged-custom"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (custom.trim()) {
                                    const label = custom.trim();
                                    const known = options.find((option) => option.label === label);
                                    updateCustom(known?.id || label, editing || undefined);
                                    setCustom("");
                                    setEditing("");
                                    setAdding(false);
                                }
                            }}
                        >
                            <input aria-label="自定义选项" autoFocus value={custom} maxLength={200} onChange={(event) => setCustom(event.target.value)} disabled={blocked} />
                            <button disabled={blocked || !custom.trim()}>{editing ? "保存" : "添加"}</button>
                        </form>
                    ) : (
                        <button className="agent-paged-add" disabled={blocked} onClick={() => setAdding(true)}>
                            <Plus size={14} />
                            添加选项
                        </button>
                    )
                ) : null}
            </div>
            {error && (
                <p role="alert" className="agent-paged-error">
                    {error}
                </p>
            )}
            <footer>
                <nav className="agent-paged-tabs" aria-label="填写页签">
                    {fields.map((item, index) => (
                        <button
                            type="button"
                            key={item.id}
                            aria-label={`第 ${index + 1} 页：${item.title}`}
                            aria-current={index === page ? "step" : undefined}
                            data-complete={questionFieldComplete({ ...item, required: true }, values[item.id]) || undefined}
                            disabled={blocked}
                            onClick={() => changePage(index)}
                        >
                            {index + 1}
                        </button>
                    ))}
                </nav>
                <button type="button" className="agent-paged-continue" disabled={blocked || !complete} onClick={submit}>
                    {uploading ? "正在上传" : page === fields.length - 1 ? "确认并继续" : "继续"}
                    <ChevronRight size={15} />
                </button>
            </footer>
        </section>
    );
}
