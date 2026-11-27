import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import localforage from "localforage";
import { useParams, Link, useNavigate, useLocation } from "react-router";
import { ChevronRight, Loader2, AlertCircle, RefreshCw, Coins, RotateCcw } from "lucide-react";
import { App } from "antd";
import { useUserStore } from "@/stores/use-user-store";
import { useAssetStore } from "@/stores/use-asset-store";
import { formatCredits } from "@/constant/credits";
import { ApiError } from "@/services/api/request";
import { uploadResourceFile } from "@/services/api/resources";
import { GenerationTaskTerminalError } from "@/services/api/task-center";
import { generationErrorMessage } from "@/lib/generation-error";
import type {
    AIVideoTemplateCard,
    AIVideoTemplateClip,
    AIVideoTemplateDetail,
    AIVideoTemplateQuote,
    UploadSlotState,
} from "@/types/ai-video-template";
import {
    getAIVideoTemplate,
    getAIVideoTemplateQuote,
    quoteAIVideoTemplateGeneration,
    createAIVideoTemplateGeneration,
    extractTaskVideoUrl,
    pollGenerationTaskUntilDone,
    listAIVideoTemplates,
    clearAIVideoTemplateCache,
} from "@/services/api/ai-video-templates";
import { ClipPlayer } from "./components/clip-player";
import { TemplateCard } from "./components/template-card";
import { selectRelatedTemplates } from "./related-templates";
import { UploadSlots, effectiveSlots } from "./components/upload-slots";
import { GenerationOptions } from "./components/generation-options";
import { ExtraField, PromptCard } from "./components/prompt-card";
import { ArticleSection } from "./components/article-section";
import { BackToTop, scrollPageTop } from "./components/back-to-top";
import { categoryLabel } from "./components/categories";
import { isGenerationWorking, type GenerationPhase, type GenerationErrorState } from "./components/generation-types";
import { formatClipLength, formatCount, heatStageLabel } from "./utils";
import "./ai-video-templates.css";

const GUEST_DRAFT_KEY_PREFIX = "aivt_guest_draft_";
const guestPendingFiles = new Map<string, Record<number, File>>();
const guestPhotoCache = localforage.createInstance({ name: "aivt-guest-photos" });

const REPLACEMENT_LABELS: Record<string, string> = {
    product: "商品主体",
    person: "人物出镜",
    pet: "宠物主角",
    background: "背景场景",
    person_background: "人物与场景",
};

const REPLACEMENT_HINTS: Record<string, string> = {
    product: "替换为你的商品主体，保留原片运镜、光影与镜头节奏。",
    person: "将你上传的人物自然融入参考镜头与动作节奏中。",
    pet: "用你的宠物照片替换出镜主体，保留生动镜头表现。",
    background: "替换为自定义场景环境，保留参考动作与构图节奏。",
    person_background: "先上传主体照片，最后一个槽位上传目标背景场景照片。",
};

function guestPhotoKey(slug: string) {
    const key = "aivt-guest-session";
    let session = sessionStorage.getItem(key);
    if (!session) {
        session = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : String(Date.now());
        sessionStorage.setItem(key, session);
    }
    return `${session}:${slug}`;
}

function isInsufficientCreditsFailure(error: unknown): boolean {
    if (error instanceof ApiError && error.reason === "quota_exceeded") return true;
    const text = error instanceof Error ? error.message : String(error || "");
    return /积分不足|额度不足|quota_exceeded|insufficient_credits/i.test(text);
}

export default function AIVideoTemplateDetailPage() {
    const { message } = App.useApp();
    const { slug = "" } = useParams<{ slug: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const user = useUserStore((state) => state.user);
    const isGuest = !user;

    const [detail, setDetail] = useState<AIVideoTemplateDetail | null>(null);
    const [activeClip, setActiveClip] = useState<AIVideoTemplateClip | null>(null);
    const [relatedTemplates, setRelatedTemplates] = useState<AIVideoTemplateCard[]>([]);
    const [attention, setAttention] = useState(false);
    const [summaryOpen, setSummaryOpen] = useState(false);
    const makeAreaRef = useRef<HTMLDivElement>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [retryCount, setRetryCount] = useState(0);

    // 照片槽位上传状态
    const [slotStates, setSlotStates] = useState<Record<number, UploadSlotState>>({});
    const uploadControllersRef = useRef<Record<number, AbortController>>({});

    // 生成配置
    const [mode, setMode] = useState<"face_replace" | "scene_match">("face_replace");
    const [replacement, setReplacement] = useState("product");
    const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
    const [sceneInput, setSceneInput] = useState("");
    const [extraInstruction, setExtraInstruction] = useState("");
    const [resolution, setResolution] = useState<string>("720p");
    const [model, setModel] = useState<string | undefined>();
    const [quote, setQuote] = useState<AIVideoTemplateQuote | null>(null);

    // 生成状态机
    const [generationPhase, setGenerationPhase] = useState<GenerationPhase>("idle");
    const [generationProgress, setGenerationProgress] = useState(0);
    const [resultVideoUrl, setResultVideoUrl] = useState<string | null>(null);
    const [generationError, setGenerationError] = useState<GenerationErrorState | null>(null);
    const [isSaved, setIsSaved] = useState(false);
    const genAbortControllerRef = useRef<AbortController | null>(null);
    const guestPhotoWriteRef = useRef<Promise<unknown>>(Promise.resolve());
    const [guestPhotosRestored, setGuestPhotosRestored] = useState(false);

    useEffect(() => {
        document.querySelector(".aivt-page-root")?.scrollTo({ top: 0 });
    }, [slug]);

    const handleRetry = useCallback(() => {
        setError(null);
        setRetryCount((count) => count + 1);
    }, []);

    // 恢复访客草稿配置
    useEffect(() => {
        try {
            const saved = localStorage.getItem(`${GUEST_DRAFT_KEY_PREFIX}${slug}`);
            if (saved) {
                const parsed = JSON.parse(saved) as {
                    mode?: "face_replace" | "scene_match";
                    selectedOptionIds?: string[];
                    sceneInput?: string;
                    extraInstruction?: string;
                    resolution?: string;
                };
                if (parsed.mode) setMode(parsed.mode);
                if (Array.isArray(parsed.selectedOptionIds)) setSelectedOptionIds(parsed.selectedOptionIds);
                if (parsed.sceneInput) setSceneInput(parsed.sceneInput);
                if (parsed.extraInstruction) setExtraInstruction(parsed.extraInstruction);
                if (parsed.resolution) setResolution(parsed.resolution);
            }
        } catch {
            // 忽略草稿解析失败。
        }
    }, [slug]);

    // 恢复访客暂存的参考照片
    useEffect(() => {
        let current = true;
        void (async () => {
            const pending = guestPendingFiles.get(slug) || (await guestPhotoCache.getItem<Record<number, File>>(guestPhotoKey(slug)));
            if (!current) return;
            if (pending && Object.keys(pending).length > 0) {
                guestPendingFiles.set(slug, pending);
                setSlotStates((prev) => {
                    const next = { ...prev };
                    Object.entries(pending).forEach(([idxStr, file]) => {
                        const idx = Number(idxStr);
                        if (!next[idx]?.previewUrl) {
                            next[idx] = {
                                file,
                                previewUrl: URL.createObjectURL(file),
                                status: "ready",
                                progress: 100,
                            };
                        }
                    });
                    return next;
                });
            }
        })()
            .catch(() => undefined)
            .finally(() => {
                if (current) setGuestPhotosRestored(true);
            });
        return () => {
            current = false;
        };
    }, [slug]);

    // 访客登录返回后，自动上传暂存照片
    useEffect(() => {
        if (!user || !guestPhotosRestored) return;
        const pending = guestPendingFiles.get(slug);
        if (!pending || Object.keys(pending).length === 0) return;

        Object.entries(pending).forEach(([idxStr, file]) => {
            const idx = Number(idxStr);
            const controller = new AbortController();
            uploadControllersRef.current[idx] = controller;

            setSlotStates((prev) => ({
                ...prev,
                [idx]: {
                    file,
                    previewUrl: prev[idx]?.previewUrl || URL.createObjectURL(file),
                    status: "uploading",
                    progress: 0,
                },
            }));

            uploadResourceFile(
                file,
                "image",
                { fileName: file.name, signal: controller.signal },
                (uploadedBytes, totalBytes) => {
                    const progress = totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 50;
                    setSlotStates((prev) => {
                        if (!prev[idx] || prev[idx].status !== "uploading") return prev;
                        return { ...prev, [idx]: { ...prev[idx], progress } };
                    });
                },
            )
                .then((resource) => {
                    delete uploadControllersRef.current[idx];
                    const current = guestPendingFiles.get(slug);
                    if (current) {
                        delete current[idx];
                        if (Object.keys(current).length === 0) {
                            guestPendingFiles.delete(slug);
                            void guestPhotoCache.removeItem(guestPhotoKey(slug));
                        }
                    }
                    setSlotStates((prev) => {
                        if (!prev[idx]) return prev;
                        return {
                            ...prev,
                            [idx]: { ...prev[idx], status: "ready", progress: 100, resourceId: resource.id },
                        };
                    });
                })
                .catch((err) => {
                    delete uploadControllersRef.current[idx];
                    if (controller.signal.aborted) return;
                    setSlotStates((prev) => {
                        if (!prev[idx]) return prev;
                        return {
                            ...prev,
                            [idx]: { ...prev[idx], status: "error", error: err instanceof Error ? err.message : String(err) },
                        };
                    });
                });
        });
    }, [user, slug, guestPhotosRestored]);

    useEffect(() => {
        return () => {
            Object.values(uploadControllersRef.current).forEach((ctrl) => ctrl.abort());
            uploadControllersRef.current = {};
            genAbortControllerRef.current?.abort();
        };
    }, []);

    // 拉取模板详情与同品类推荐
    useEffect(() => {
        const controller = new AbortController();
        setIsLoading(true);
        setError(null);
        if (user?.id) {
            clearAIVideoTemplateCache(slug);
        }

        void getAIVideoTemplate(slug, "zh-CN", controller.signal)
            .then(async (data) => {
                if (controller.signal.aborted) return;
                setDetail(data);
                setReplacement(data.replacementDefault || data.replacementChoices?.[0] || "product");
                const preferredModelObj = data.models?.find((item) => item.id === data.defaultModel) || data.models?.[0];
                const preferredModel = preferredModelObj?.id || data.defaultModel;
                setModel(preferredModel);
                if (preferredModelObj?.resolutions?.length) {
                    setResolution((prev) => (preferredModelObj.resolutions.includes(prev) ? prev : preferredModelObj.resolutions[0]));
                }
                const firstClip: AIVideoTemplateClip | null =
                    data.clips?.[0] ||
                    (data.previewUrl
                        ? {
                              id: "default",
                              title: data.title,
                              plays: data.plays,
                              likes: data.likes,
                              durationMs: 5000,
                              width: 720,
                              height: 1280,
                              coverUrl: data.coverUrl,
                              previewUrl: data.previewUrl,
                              fullUrl: data.previewUrl,
                          }
                        : null);
                setActiveClip(firstClip);
                setIsLoading(false);

                const category = data.categories?.[0];
                const byCategory = category
                    ? await listAIVideoTemplates({ category, sort: "hot", limit: 9, locale: "zh-CN" }).catch(() => ({ items: [] as AIVideoTemplateCard[] }))
                    : { items: [] as AIVideoTemplateCard[] };
                let items = selectRelatedTemplates(slug, category, byCategory.items, []);
                if (items.length < 8) {
                    const hub = await listAIVideoTemplates({ sort: "hot", limit: 17, locale: "zh-CN" }).catch(() => ({ items: [] as AIVideoTemplateCard[] }));
                    items = selectRelatedTemplates(slug, category, byCategory.items, hub.items);
                }
                if (!controller.signal.aborted) setRelatedTemplates(items.slice(0, 8));
            })
            .catch((err) => {
                if (controller.signal.aborted) return;
                setError(err instanceof Error ? err.message : "模板详情加载失败，请重试");
                setIsLoading(false);
            });

        return () => controller.abort();
    }, [slug, retryCount, user?.id]);

    const uploadedImageCount = useMemo(
        () => Math.max(1, Object.values(slotStates).filter((state) => Boolean(state.previewUrl || state.resourceId)).length),
        [slotStates],
    );

    // 实时拉取后端积分报价（仅展示后端真实返回值，绝不捏造数字）
    useEffect(() => {
        if (!activeClip) return;
        const controller = new AbortController();
        setQuote(null);

        void getAIVideoTemplateQuote(slug, { clipId: activeClip.id, resolution, model, imageCount: uploadedImageCount }, controller.signal)
            .then((nextQuote) => {
                if (!controller.signal.aborted) setQuote(nextQuote);
            })
            .catch(() => {
                if (!controller.signal.aborted) setQuote(null);
            });

        return () => controller.abort();
    }, [slug, activeClip, resolution, model, user?.id, uploadedImageCount]);

    // 为访客保存配置草稿
    useEffect(() => {
        if (!isGuest) return;
        try {
            localStorage.setItem(
                `${GUEST_DRAFT_KEY_PREFIX}${slug}`,
                JSON.stringify({ mode, selectedOptionIds, sceneInput, extraInstruction, resolution }),
            );
        } catch {
            // 忽略存储异常。
        }
    }, [isGuest, slug, mode, selectedOptionIds, sceneInput, extraInstruction, resolution]);

    const handlePickPhoto = useCallback(
        (slotIndex: number, file: File) => {
            const existingController = uploadControllersRef.current[slotIndex];
            if (existingController) {
                existingController.abort();
                delete uploadControllersRef.current[slotIndex];
            }

            const prevPreview = slotStates[slotIndex]?.previewUrl;
            if (prevPreview && prevPreview.startsWith("blob:")) {
                URL.revokeObjectURL(prevPreview);
            }

            const previewUrl = URL.createObjectURL(file);

            if (isGuest) {
                const currentPending = guestPendingFiles.get(slug) || {};
                currentPending[slotIndex] = file;
                guestPendingFiles.set(slug, currentPending);
                guestPhotoWriteRef.current = guestPhotoCache.setItem(guestPhotoKey(slug), { ...currentPending });

                setSlotStates((prev) => ({
                    ...prev,
                    [slotIndex]: { file, previewUrl, status: "ready", progress: 100 },
                }));
                return;
            }

            const controller = new AbortController();
            uploadControllersRef.current[slotIndex] = controller;

            setSlotStates((prev) => ({
                ...prev,
                [slotIndex]: { file, previewUrl, status: "uploading", progress: 0 },
            }));

            uploadResourceFile(
                file,
                "image",
                { fileName: file.name, signal: controller.signal },
                (uploadedBytes, totalBytes) => {
                    const progress = totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 50;
                    setSlotStates((prev) => {
                        if (!prev[slotIndex] || prev[slotIndex].status !== "uploading") return prev;
                        return { ...prev, [slotIndex]: { ...prev[slotIndex], progress } };
                    });
                },
            )
                .then((resource) => {
                    delete uploadControllersRef.current[slotIndex];
                    setSlotStates((prev) => {
                        if (!prev[slotIndex]) return prev;
                        return {
                            ...prev,
                            [slotIndex]: { ...prev[slotIndex], status: "ready", progress: 100, resourceId: resource.id },
                        };
                    });
                })
                .catch((err) => {
                    delete uploadControllersRef.current[slotIndex];
                    if (controller.signal.aborted) return;
                    setSlotStates((prev) => {
                        if (!prev[slotIndex]) return prev;
                        return {
                            ...prev,
                            [slotIndex]: { ...prev[slotIndex], status: "error", error: err instanceof Error ? err.message : String(err) },
                        };
                    });
                });
        },
        [isGuest, slug, slotStates],
    );

    const handleRemovePhoto = useCallback(
        (slotIndex: number) => {
            const controller = uploadControllersRef.current[slotIndex];
            if (controller) {
                controller.abort();
                delete uploadControllersRef.current[slotIndex];
            }

            const prevPreview = slotStates[slotIndex]?.previewUrl;
            if (prevPreview && prevPreview.startsWith("blob:")) {
                URL.revokeObjectURL(prevPreview);
            }

            const currentPending = guestPendingFiles.get(slug);
            if (currentPending) {
                delete currentPending[slotIndex];
                guestPhotoWriteRef.current = guestPhotoCache.setItem(guestPhotoKey(slug), { ...currentPending });
            }

            setSlotStates((prev) => {
                const next = { ...prev };
                delete next[slotIndex];
                return next;
            });
        },
        [slug, slotStates],
    );

    const handleModeChange = useCallback((newMode: "face_replace" | "scene_match") => {
        setMode(newMode);
        if (newMode === "scene_match") {
            setSelectedOptionIds((prev) => prev.filter((id) => id !== "keep-background-light"));
        }
    }, []);

    const handleToggleOption = useCallback(
        (optionId: string) => {
            const opt = detail?.options?.find((item) => item.id === optionId);
            if (!opt) return;

            setSelectedOptionIds((prev) => {
                if (prev.includes(optionId)) {
                    return prev.filter((id) => id !== optionId);
                }
                if (opt.group) {
                    const optionsList = detail?.options || [];
                    const sameGroupOthers = new Set(optionsList.filter((item) => item.group === opt.group && item.id !== optionId).map((item) => item.id));
                    return [...prev.filter((id) => !sameGroupOthers.has(id)), optionId];
                }
                return [...prev, optionId];
            });
        },
        [detail],
    );

    const canGenerate = useMemo(() => {
        if (!detail) return false;
        return effectiveSlots(detail.slots || [], replacement).every((slot, idx) => {
            if (!slot.required) return true;
            const state = slotStates[idx];
            if (!state) return false;
            if (isGuest) return Boolean(state.file || state.previewUrl);
            return Boolean(state.resourceId);
        });
    }, [detail, slotStates, isGuest, replacement]);

    useEffect(() => {
        if (canGenerate) setAttention(false);
    }, [canGenerate]);

    const hasUploadingSlot = useMemo(() => Object.values(slotStates).some((state) => state.status === "uploading"), [slotStates]);
    const isWorking = isGenerationWorking(generationPhase);
    const quoteExplicitlyUnavailable = quote !== null && quote.available === false;
    const hasLiveQuote = Boolean(quote && quote.available !== false && quote.totalCredits > 0);

    const handleGenerate = useCallback(async () => {
        if (isWorking || !activeClip || !detail) return;
        if (!canGenerate) {
            setAttention(true);
            makeAreaRef.current?.querySelector(".aivt-drops")?.scrollIntoView({ block: "center", behavior: "smooth" });
            return;
        }

        if (isGuest) {
            await guestPhotoWriteRef.current;
            const returnUrl = encodeURIComponent(location.pathname + location.search);
            navigate(`/login?next=${returnUrl}`);
            return;
        }

        genAbortControllerRef.current?.abort();
        const abortController = new AbortController();
        genAbortControllerRef.current = abortController;

        setGenerationError(null);
        setResultVideoUrl(null);
        setGenerationProgress(0);
        setIsSaved(false);

        try {
            const slotLimit = effectiveSlots(detail.slots || [], replacement).length;
            const sortedIndices = Object.keys(slotStates)
                .map(Number)
                .filter((index) => index < slotLimit)
                .sort((a, b) => a - b);

            const resourceIds: string[] = [];
            for (const idx of sortedIndices) {
                const state = slotStates[idx];
                if (!state) continue;

                if (state.resourceId) {
                    resourceIds.push(state.resourceId);
                } else if (state.file) {
                    setGenerationPhase("uploading");
                    const res = await uploadResourceFile(
                        state.file,
                        "image",
                        { fileName: state.file.name, signal: abortController.signal },
                        (uploaded, total) => setGenerationProgress(total > 0 ? Math.round((uploaded / total) * 100) : 50),
                    );
                    resourceIds.push(res.id);
                    setSlotStates((prev) => ({
                        ...prev,
                        [idx]: { ...prev[idx], resourceId: res.id, status: "ready", progress: 100 },
                    }));
                }
            }

            if (resourceIds.length === 0) {
                throw new Error("请先上传至少一张参考照片");
            }

            const requestBody = {
                replacement,
                model,
                clipId: activeClip.id,
                images: resourceIds,
                mode,
                optionIds: selectedOptionIds,
                scene: sceneInput.trim() || undefined,
                extra: Array.from(extraInstruction.trim()).slice(0, 200).join("") || undefined,
                resolution,
                locale: "zh-CN",
            };

            setGenerationPhase("quoting");
            const priceConfirmation = await quoteAIVideoTemplateGeneration(slug, requestBody, abortController.signal);

            setGenerationPhase("queued");
            const task = await createAIVideoTemplateGeneration(slug, { ...requestBody, priceConfirmation }, abortController.signal);

            setGenerationPhase(task.status === "running" ? "generating" : "queued");
            const completed = await pollGenerationTaskUntilDone(task.id, {
                signal: abortController.signal,
                onProgress: (progress, current) => {
                    setGenerationProgress(progress);
                    if (current.status === "running") setGenerationPhase("generating");
                    else if (current.status === "queued") setGenerationPhase("queued");
                },
            });

            const videoUrl = extractTaskVideoUrl(completed);
            if (!videoUrl) {
                throw new Error("视频已完成但未返回播放地址，请在任务中心查看结果");
            }
            setResultVideoUrl(videoUrl);
            setGenerationPhase("done");
        } catch (err) {
            if (abortController.signal.aborted) return;
            const insufficientCredits = isInsufficientCreditsFailure(err);
            let errorMsg = generationErrorMessage(err);
            if (err instanceof GenerationTaskTerminalError && err.task.billing?.refundedMicrocredits && err.task.billing.refundedMicrocredits > 0) {
                errorMsg = `${errorMsg}（已自动退还 ${formatCredits(err.task.billing.refundedMicrocredits, 2)} 积分）`;
            }
            setGenerationError({
                title: insufficientCredits ? "可用积分不足" : "生成未完成",
                message: errorMsg,
                isInsufficientCredits: insufficientCredits,
                canRetry: !insufficientCredits,
            });
            setGenerationPhase("failed");
        }
    }, [
        isWorking,
        activeClip,
        detail,
        canGenerate,
        isGuest,
        location.pathname,
        location.search,
        navigate,
        slotStates,
        replacement,
        model,
        mode,
        selectedOptionIds,
        sceneInput,
        extraInstruction,
        resolution,
        slug,
    ]);

    const handleMakeAgain = useCallback(() => {
        setResultVideoUrl(null);
        setGenerationPhase("idle");
        setGenerationError(null);
        setGenerationProgress(0);
        setIsSaved(false);
    }, []);

    const handleSaveToLibrary = useCallback(() => {
        if (!resultVideoUrl || !detail) return;
        try {
            const fallbackWidth = resolution === "1080p" ? 1080 : resolution === "480p" ? 480 : 720;
            const fallbackHeight = resolution === "1080p" ? 1920 : resolution === "480p" ? 854 : 1280;
            useAssetStore.getState().addAsset({
                kind: "video",
                title: `${detail.title} - AI 同款视频`,
                coverUrl: activeClip?.coverUrl || detail.coverUrl || "",
                tags: ["ai-video-template", "generated"],
                data: {
                    url: resultVideoUrl,
                    width: activeClip?.width || fallbackWidth,
                    height: activeClip?.height || fallbackHeight,
                    durationMs: activeClip?.durationMs,
                    bytes: 0,
                    mimeType: "video/mp4",
                },
            });
            setIsSaved(true);
            message.success("已保存到资产库");
        } catch (err) {
            message.error(err instanceof Error ? err.message : "保存到资产库失败");
        }
    }, [resultVideoUrl, detail, activeClip?.coverUrl, activeClip?.durationMs, activeClip?.width, activeClip?.height, resolution, message]);

    if (error || (!isLoading && !detail)) {
        return (
            <div className="aivt-page-root">
                <div className="aivt-state is-page" role="alert">
                    <AlertCircle aria-hidden="true" />
                    <p>{error || "未找到对应的 AI 视频模板"}</p>
                    <div className="aivt-state-actions">
                        <button type="button" onClick={handleRetry} className="aivt-btn-quiet">
                            <RefreshCw aria-hidden="true" />
                            <span>重试</span>
                        </button>
                        <Link to="/ai-video-templates" className="aivt-btn-quiet">
                            返回模板广场
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    if (isLoading || !detail || !activeClip) {
        return (
            <div className="aivt-page-root">
                <div className="aivt-state is-page" role="status">
                    <Loader2 className="aivt-spin" aria-hidden="true" />
                    <p>正在加载模板详情…</p>
                </div>
            </div>
        );
    }

    const content = detail.content?.["zh-CN"] || detail.content?.["zh"] || detail.content?.["en-US"] || Object.values(detail.content || {})[0];
    const displayTitle = detail.title || content?.title || detail.slug.replace(/-/g, " ");
    const headline = detail.headline?.trim() || displayTitle;
    const summary = content?.summary?.trim() || "";
    const slots = effectiveSlots(detail.slots || [], replacement);
    const missingCount = slots.filter((slot, idx) => slot.required && !slotStates[idx]?.previewUrl).length;
    const priceText = hasLiveQuote && quote ? quote.totalCredits.toFixed(1).replace(/\.0$/, "") : "";
    const stageText = heatStageLabel(detail.heatStage);
    const categoryId = detail.categories?.[0]?.replace(/-trends$/, "");
    const currentCatLabel = categoryLabel(categoryId);
    const clipLength = formatClipLength(activeClip.durationMs);
    const prompt = detail.prompt && detail.prompt.text?.trim() ? detail.prompt : undefined;
    const firstPhoto = slotStates[0]?.previewUrl;
    const replacementChoices = detail.replacementChoices?.length ? detail.replacementChoices : ["product", "person", "background"];

    const ctaLabel = isWorking
        ? generationPhase === "uploading"
            ? "正在上传参考图…"
            : generationPhase === "quoting"
              ? "正在确认报价…"
              : generationPhase === "queued"
                ? "任务排队中…"
                : "正在生成同款视频…"
        : isGuest
          ? "登录后制作同款视频"
          : priceText
            ? `制作同款视频 · ${priceText} 积分`
            : "制作同款视频";

    const scrollToMake = () => {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        makeAreaRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
        makeAreaRef.current?.querySelector<HTMLElement>(".aivt-drop-empty, .aivt-primary")?.focus({ preventScroll: true });
    };

    const attentionText = attention && missingCount > 0 ? (missingCount === 1 ? "请先上传一张参考照片" : `请先上传 ${missingCount} 张参考照片`) : "";

    return (
        <div className="aivt-page-root aivt-detail-page">
            <div className="aivt-shell is-narrow">
                <nav className="aivt-crumbs" aria-label="面包屑导航">
                    <ol>
                        <li>
                            <Link to="/ai-video-templates">AI 视频模板</Link>
                        </li>
                        {categoryId && currentCatLabel && (
                            <li>
                                <ChevronRight aria-hidden="true" />
                                <Link to={`/ai-video-templates?category=${encodeURIComponent(categoryId)}`}>{currentCatLabel}</Link>
                            </li>
                        )}
                        <li aria-current="page">
                            <ChevronRight aria-hidden="true" />
                            <span>{displayTitle}</span>
                        </li>
                    </ol>
                </nav>

                <section className="aivt-stage">
                    <div className="aivt-stage-media">
                        <ClipPlayer
                            clips={detail.clips?.length ? detail.clips : [activeClip]}
                            activeClip={activeClip}
                            onSelectClip={setActiveClip}
                            resultVideoUrl={resultVideoUrl}
                            generationPhase={generationPhase}
                            generationProgress={generationProgress}
                            generationError={generationError}
                            onMakeAgain={handleMakeAgain}
                            onRetry={() => void handleGenerate()}
                            onSaveToLibrary={handleSaveToLibrary}
                            isSaved={isSaved}
                            templateTitle={displayTitle}
                            attribution={detail.attribution}
                            attributionUrl={detail.attributionUrl}
                        />
                    </div>

                    <div className="aivt-make" ref={makeAreaRef}>
                        {stageText && (
                            <p className="aivt-eyebrow aivt-make-eyebrow">
                                <span className={`aivt-dot is-${detail.heatStage}`} aria-hidden="true" />
                                {stageText} · {formatCount(detail.plays)} 播放
                            </p>
                        )}
                        <h1 className="aivt-serif aivt-make-title">{headline}</h1>
                        {summary && (
                            <div className="aivt-make-summary-wrap">
                                <p id="aivt-summary" className={`aivt-lede aivt-make-summary${summaryOpen ? "" : " is-clamped"}`}>
                                    {summary}
                                </p>
                                {summary.length > 100 && (
                                    <button type="button" className="aivt-link-btn" aria-expanded={summaryOpen} aria-controls="aivt-summary" onClick={() => setSummaryOpen((v) => !v)}>
                                        {summaryOpen ? "收起简介" : "展开简介"}
                                    </button>
                                )}
                            </div>
                        )}

                        <div className="aivt-more-row">
                            <p className="aivt-label">替换主体</p>
                            <div className="aivt-segmented is-block aivt-replacements" role="group" aria-label="替换主体">
                                {replacementChoices.map((choice) => (
                                    <button
                                        key={choice}
                                        type="button"
                                        aria-pressed={replacement === choice}
                                        className={replacement === choice ? "is-active" : undefined}
                                        onClick={() => {
                                            setReplacement(choice);
                                            setMode("face_replace");
                                        }}
                                    >
                                        {REPLACEMENT_LABELS[choice] || choice}
                                    </button>
                                ))}
                            </div>
                            <p className="aivt-more-desc">{REPLACEMENT_HINTS[replacement] || "上传清晰主体照片，系统将自动融入参考镜头。"}</p>
                        </div>

                        <UploadSlots
                            replacement={replacement}
                            slots={detail.slots || []}
                            slotStates={slotStates}
                            onPickFile={handlePickPhoto}
                            onRemovePhoto={handleRemovePhoto}
                            attention={attention && missingCount > 0}
                        />
                        {attentionText && (
                            <p className="aivt-attention" role="alert">
                                {attentionText}
                            </p>
                        )}

                        <div className="aivt-cta">
                            <button
                                type="button"
                                className="aivt-primary"
                                onClick={() => void handleGenerate()}
                                disabled={isWorking || hasUploadingSlot || (!isGuest && quoteExplicitlyUnavailable)}
                                aria-busy={isWorking || undefined}
                            >
                                {(isWorking || hasUploadingSlot) && <Loader2 className="aivt-spin" aria-hidden="true" />}
                                <span>{ctaLabel}</span>
                            </button>

                            {quoteExplicitlyUnavailable && (!isGuest || !detail.models?.length) && (
                                <p className="aivt-quote-unavailable" role="status">
                                    {quote?.reason?.trim() || "当前所选视频模型暂未配置可用渠道或计费规则，请切换模型或联系管理员配置。"}
                                </p>
                            )}

                            <ul className="aivt-cta-meta">
                                {hasLiveQuote && quote && quote.creditsPerSecond > 0 && quote.durationSeconds > 0 && (
                                    <li>
                                        <Coins aria-hidden="true" />
                                        {quote.creditsPerSecond.toFixed(1).replace(/\.0$/, "")} 积分/秒 × {quote.durationSeconds.toFixed(1).replace(/\.0$/, "")} 秒
                                    </li>
                                )}
                                {isGuest && quoteExplicitlyUnavailable && detail.models && detail.models.length > 0 && (
                                    <li>
                                        <Coins aria-hidden="true" />
                                        {quote?.reason?.trim() || "登录后查看实时积分报价"}
                                    </li>
                                )}
                                <li>
                                    <RotateCcw aria-hidden="true" />
                                    生成失败自动退还积分
                                </li>
                            </ul>
                        </div>

                        {prompt && <PromptCard prompt={prompt} activeClip={activeClip} slots={slots} slotStates={slotStates} />}

                        <ExtraField
                            id="aivt-extra"
                            value={extraInstruction}
                            length={Array.from(extraInstruction).length}
                            onChange={setExtraInstruction}
                        />

                        <dl className="aivt-glass aivt-details">
                            <div>
                                <dt>输出清晰度</dt>
                                <dd>{resolution}</dd>
                            </div>
                            {clipLength && (
                                <div>
                                    <dt>参考时长</dt>
                                    <dd>{clipLength}</dd>
                                </div>
                            )}
                            <div>
                                <dt>所需照片</dt>
                                <dd>{slots.length} 张</dd>
                            </div>
                            <div>
                                <dt>画幅比例</dt>
                                <dd>{detail.aspectRatio || "9:16"}</dd>
                            </div>
                        </dl>

                        <GenerationOptions
                            models={detail.models}
                            model={model}
                            onModelChange={(id) => {
                                setQuote(null);
                                setModel(id);
                                const supported = detail.models?.find((item) => item.id === id)?.resolutions;
                                if (supported?.length && !supported.includes(resolution)) {
                                    setResolution(supported[0]);
                                }
                            }}
                            mode={mode}
                            onModeChange={handleModeChange}
                            options={detail.options || []}
                            selectedOptionIds={selectedOptionIds}
                            onToggleOption={handleToggleOption}
                            sceneInput={sceneInput}
                            onSceneInputChange={setSceneInput}
                            resolution={resolution}
                            onResolutionChange={setResolution}
                        />
                    </div>

                    <aside className="aivt-related-rail" aria-label="相似模板">
                        <div className="aivt-related-rail-head">
                            <p className="aivt-h3">相似模板</p>
                            <Link to={categoryId ? `/ai-video-templates?category=${encodeURIComponent(categoryId)}` : "/ai-video-templates"}>查看全部 →</Link>
                        </div>
                        <div className="aivt-related-rail-list">
                            {relatedTemplates.map((item) => (
                                <TemplateCard key={item.slug} template={item} compact />
                            ))}
                        </div>
                    </aside>
                </section>

                <ArticleSection
                    content={content}
                    name={displayTitle}
                    clipCoverUrl={activeClip.coverUrl}
                    photoUrl={firstPhoto}
                    resultUrl={generationPhase === "done" ? resultVideoUrl : null}
                    related={relatedTemplates}
                    currentSlug={detail.slug}
                    ctaLabel={priceText ? `制作同款视频 · ${priceText} 积分` : "制作同款视频"}
                    onMake={scrollToMake}
                    onTop={scrollPageTop}
                />
            </div>

            <BackToTop />
            <div className="aivt-mobile-bar">
                <button
                    type="button"
                    className="aivt-primary"
                    onClick={() => void handleGenerate()}
                    disabled={isWorking || hasUploadingSlot || (!isGuest && quoteExplicitlyUnavailable)}
                >
                    {(isWorking || hasUploadingSlot) && <Loader2 className="aivt-spin" aria-hidden="true" />}
                    <span>{ctaLabel}</span>
                </button>
            </div>
        </div>
    );
}
