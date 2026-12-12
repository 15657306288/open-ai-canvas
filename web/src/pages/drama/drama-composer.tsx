import { App, Switch, Tooltip } from "antd";
import { motion, useReducedMotion } from "motion/react";
import { LoaderCircle, Music2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";

import { useAuthEntry } from "@/hooks/use-auth-entry";
import { LEGACY_TEXT_THINKING_CONFIG, resolveThinkingLevel, thinkingLevelsFor, type ThinkingRequest } from "@/lib/text-thinking";
import { canvasResourceMentionToken } from "@/lib/canvas/canvas-resource-references";
import { modelCapabilityConfigFor } from "@/lib/model-capabilities";
import { preserveImageSettings, preserveVideoSettings } from "@/lib/media-settings";
import { resolveCompatibleModel, type ModelRequirements } from "@/lib/model-selection";
import { resolveModelRequestConfig, useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import { useAssetStore } from "@/stores/use-asset-store";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useUserStore } from "@/stores/use-user-store";
import { useCreationPreferencesStore } from "@/stores/use-creation-preferences-store";
import { useAgentReasoningPreference } from "@/components/canvas/use-agent-reasoning-preference";
import { useSkillLibraryAccess, captureSkillLibraryAccess, isSkillLibraryAccessCurrent } from "@/lib/skill-access";
import { buildSkillMentionReferences } from "@/services/skill-runtime";
import type { Skill } from "@/services/api/skills";
import { uploadMediaFile } from "@/services/file-storage";
import { uploadImage } from "@/services/image-storage";
import {
    creationAudioAsset,
    creationAttachmentFromAsset,
    creationAttachmentFromAudioAsset,
    creationAttachmentFromVideoAsset,
    creationFileAccepted,
    creationImageAsset,
    creationVideoAsset,
    type CreationAttachment,
    type CreationMode,
} from "@/components/creation-shared/creation-assets";
import { buildCreationMentionReferences, type CreationReference } from "@/components/creation-shared/creation-references";
import { creationVideoConfig, creationVideoSettings } from "@/components/creation-shared/creation-generation-config";
import { CreationComposer } from "@/components/creation-shared/creation-workspace";
import { HomeMentionButton, HomeModeMenu, HomeSkillsButton, type HomeMode } from "@/components/creation-shared/home/home-composer-tools";
import type { CreationReferenceDrop } from "@/components/creation-shared/creation-reference-drop";
import { createDramaCanvas, type DramaGenerationSpec } from "./drama-launch";
import "@/components/creation-shared/home/home-jimeng.css";
import "./drama-composer.css";

export type DramaMode = "agent" | "image" | "video";
type Upload = { id: string; kind: "image" | "video" | "audio"; label: string; name: string; previewUrl: string; assetId?: string; status: "uploading" | "done" | "error" };
type Prefs = { canvas?: boolean; mode?: DramaMode };
const PREF_KEY = "meiye.drama.composer.v1";

function readPrefs(): Prefs {
    try {
        const raw = window.localStorage.getItem(PREF_KEY);
        return raw ? (JSON.parse(raw) as Prefs) : {};
    } catch {
        return {};
    }
}

function writePrefs(value: Prefs) {
    try {
        window.localStorage.setItem(PREF_KEY, JSON.stringify(value));
    } catch {
        // 浏览器禁用存储时只是不记住偏好。
    }
}

function uploadKind(file: File): Upload["kind"] | undefined {
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("video/")) return "video";
    if (file.type.startsWith("audio/")) return "audio";
    return undefined;
}

const toCreationMode = (mode: DramaMode): CreationMode => (mode === "agent" ? "text" : mode);
const toHomeMode = (mode: DramaMode): HomeMode => mode;

export function DramaComposer({ seed }: { seed?: { text: string; id: number } }) {
    const navigate = useNavigate();
    const { message } = App.useApp();
    const reduced = useReducedMotion();
    const { openAuth } = useAuthEntry();
    const config = useEffectiveConfig();
    const userId = useUserStore((state) => state.user?.id);
    const canUseSkills = useSkillLibraryAccess();
    const canvasHydrated = useCanvasStore((state) => state.hydrated);
    const addAsset = useAssetStore((state) => state.addAsset);
    const assetStore = useAssetStore((state) => state.assets);
    const creationPreferences = useCreationPreferencesStore((state) => state.preferences);
    const rememberImageSettings = useCreationPreferencesStore((state) => state.rememberImageSettings);
    const rememberVideoSettings = useCreationPreferencesStore((state) => state.rememberVideoSettings);
    const prefs = useMemo(readPrefs, []);
    const [mode, setMode] = useState<DramaMode>(prefs.mode || "agent");
    const [text, setText] = useState("");
    const [ratio, setRatio] = useState(creationPreferences.image?.ratio || "1:1");
    const [seconds, setSeconds] = useState(creationPreferences.video?.seconds || "6");
    const [quality, setQuality] = useState(creationPreferences.image?.quality || config.quality || "auto");
    const [imageResolution, setImageResolution] = useState(creationPreferences.image?.imageResolution || config.imageResolution || "auto");
    const [imageParameters, setImageParameters] = useState(creationPreferences.image?.imageParameters || "{}");
    const [count, setCount] = useState(creationPreferences.image?.count || "4");
    const [videoQuality, setVideoQuality] = useState(creationPreferences.video?.videoQuality || config.vquality || "720");
    const [uploads, setUploads] = useState<Upload[]>([]);
    const [addedSkills, setAddedSkills] = useState<Skill[]>([]);
    const skillsRequestedRef = useRef(false);
    const [launching, setLaunching] = useState(false);
    const [textStreaming] = useState(true);
    const fileInput = useRef<HTMLInputElement>(null);
    const composerFocusRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        if (!seed?.text) return;
        setText(seed.text);
        composerFocusRef.current?.focus();
    }, [seed]);
    useEffect(() => {
        writePrefs({ mode });
    }, [mode]);
    useEffect(() => {
    }, []);
    useEffect(() => {
        setAddedSkills([]);
        skillsRequestedRef.current = false;
    }, [canUseSkills, userId]);

    const loadAddedSkills = () => {
        const access = captureSkillLibraryAccess();
        if (!access || skillsRequestedRef.current) return;
        skillsRequestedRef.current = true;
        void import("@/services/api/skills")
            .then(({ listAddedSkills }) => listAddedSkills())
            .then(({ skills }) => {
                if (isSkillLibraryAccessCurrent(access)) setAddedSkills(skills);
            })
            .catch(() => {
                if (isSkillLibraryAccessCurrent(access)) {
                    skillsRequestedRef.current = false;
                    setAddedSkills([]);
                }
            });
    };

    const creationMode = toCreationMode(mode);
    const preferredModel = creationMode === "text" ? config.textModel : creationMode === "image" ? config.imageModel : config.videoModel;
    const readyUploads = uploads.filter((item): item is Upload & { assetId: string } => item.status === "done" && Boolean(item.assetId));
    const attachments = useMemo<CreationAttachment[]>(
        () =>
            readyUploads.flatMap((item) => {
                const asset = assetStore.find((entry) => entry.id === item.assetId);
                const attachment = asset?.kind === "image" ? creationAttachmentFromAsset(asset) : asset?.kind === "video" ? creationAttachmentFromVideoAsset(asset) : asset?.kind === "audio" ? creationAttachmentFromAudioAsset(asset) : undefined;
                return attachment ? [{ ...attachment, name: item.label }] : [];
            }),
        [assetStore, readyUploads],
    );
    const references = useMemo(() => buildCreationMentionReferences(canUseSkills ? addedSkills : [], attachments), [addedSkills, attachments, canUseSkills]);
    const imageProfileForPreference = modelCapabilityConfigFor(config, config.imageModel || preferredModel).image!;
    const imageSettings = useMemo(
        () =>
            preserveImageSettings(
                imageProfileForPreference,
                {
                    size: creationPreferences.image?.ratio || ratio,
                    quality: creationPreferences.image?.quality || quality,
                    imageResolution: creationPreferences.image?.imageResolution || imageResolution,
                    imageParameters: creationPreferences.image?.imageParameters || imageParameters,
                    count: creationPreferences.image?.count || count,
                    transparentBackground: config.transparentBackground,
                },
                resolveModelRequestConfig(config, config.imageModel || preferredModel).interfaceType,
            ),
        [config, count, creationPreferences.image, imageParameters, imageProfileForPreference, imageResolution, preferredModel, quality, ratio],
    );
    const videoSettings = useMemo(
        () =>
            creationVideoSettings(config, config.videoModel || preferredModel, {
                ratio: creationPreferences.video?.ratio || ratio,
                seconds: creationPreferences.video?.seconds || seconds,
                videoQuality: creationPreferences.video?.videoQuality || videoQuality,
            }),
        [config, creationPreferences.video, preferredModel, ratio, seconds, videoQuality],
    );

    useEffect(() => {
        if (mode === "image") {
            setRatio(imageSettings.size);
            setQuality(imageSettings.quality);
            setImageResolution(imageSettings.imageResolution || imageProfileForPreference.resolution.default || "auto");
            setImageParameters(imageSettings.imageParameters || "{}");
            setCount(imageSettings.count);
        } else if (mode === "video") {
            setRatio(videoSettings.ratio);
            setSeconds(videoSettings.seconds);
            setVideoQuality(videoSettings.videoQuality);
        }
    }, [imageSettings, mode, videoSettings]);

    const modelRequirements = useMemo<ModelRequirements>(
        () => ({
            capability: creationMode,
            input: {
                textCount: text.trim() ? 1 : 0,
                imageCount: attachments.filter((item) => item.type.startsWith("image/")).length,
                videoCount: attachments.filter((item) => item.type.startsWith("video/")).length,
                audioCount: attachments.filter((item) => item.type.startsWith("audio/")).length,
                characterCount: 0,
            },
            videoSeconds: creationMode === "video" ? seconds : undefined,
            imageSize: creationMode === "image" ? ratio : undefined,
            options:
                creationMode === "image"
                    ? {
                          size: ratio,
                          quality,
                          imageResolution,
                          imageParameters,
                          count: Number(count) || 1,
                          transparentBackground: config.transparentBackground === "true",
                      }
                    : creationMode === "video"
                      ? { size: ratio, videoSeconds: Number(seconds), vquality: videoQuality }
                      : {},
        }),
        [attachments, config.transparentBackground, count, creationMode, imageParameters, imageResolution, quality, ratio, seconds, text, videoQuality],
    );
    const selectedModel = resolveCompatibleModel(config, preferredModel, modelRequirements) || preferredModel;
    const imageProfile = modelCapabilityConfigFor(config, selectedModel || config.imageModel).image!;
    const videoProfile = modelCapabilityConfigFor(config, selectedModel || config.videoModel).video!;
    const textThinkingConfig = modelCapabilityConfigFor(config, selectedModel || config.textModel).text?.thinking || LEGACY_TEXT_THINKING_CONFIG;
    const textThinkingLevels = useMemo(() => thinkingLevelsFor(textThinkingConfig), [textThinkingConfig]);
    const [textThinkingRequest, setTextThinkingRequest] = useAgentReasoningPreference(userId, selectedModel, textThinkingConfig);
    const textThinkingLevel = resolveThinkingLevel(textThinkingConfig, textThinkingRequest);
    const generationConfig =
        creationMode === "video"
            ? creationVideoConfig(config, selectedModel, { ratio, seconds, videoQuality })
            : creationMode === "image"
              ? { ...config, model: selectedModel, imageModel: selectedModel, size: ratio, quality, imageResolution, imageParameters, count }
              : { ...config, model: selectedModel, textModel: selectedModel };

    const requireLogin = () => {
        if (userId) return true;
        openAuth({ preferDialog: true });
        return false;
    };
    const addFiles = async (files: File[]) => {
        if (!requireLogin()) return;
        const accepted = files.filter((file) => uploadKind(file) && creationFileAccepted(creationMode, file));
        if (!accepted.length) {
            message.warning("只支持图片、视频、音频素材");
            return;
        }
        const counters = { image: 0, video: 0, audio: 0 };
        uploads.forEach((item) => {
            counters[item.kind] += 1;
        });
        const pending = accepted.map((file) => {
            const kind = uploadKind(file)!;
            counters[kind] += 1;
            return {
                file,
                upload: {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    kind,
                    label: `${kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}${counters[kind]}`,
                    name: file.name,
                    previewUrl: kind === "audio" ? "" : URL.createObjectURL(file),
                    status: "uploading" as const,
                },
            };
        });
        setUploads((current) => [...current, ...pending.map((item) => item.upload)]);
        await Promise.all(
            pending.map(async ({ file, upload }) => {
                try {
                    let assetId: string;
                    if (upload.kind === "image") {
                        const uploaded = await uploadImage(file);
                        assetId = addAsset(creationImageAsset({ title: file.name, uploaded, metadata: { source: "drama-home", fileName: file.name } }));
                    } else {
                        const uploaded = await uploadMediaFile(file, "drama-upload");
                        const asset =
                            upload.kind === "video"
                                ? creationVideoAsset({ title: file.name, uploaded, metadata: { source: "drama-home", fileName: file.name } })
                                : creationAudioAsset({ title: file.name, uploaded, metadata: { source: "drama-home", fileName: file.name } });
                        assetId = addAsset(asset);
                    }
                    setUploads((current) => current.map((item) => (item.id === upload.id ? { ...item, assetId, status: "done" } : item)));
                } catch (error) {
                    setUploads((current) => current.map((item) => (item.id === upload.id ? { ...item, status: "error" } : item)));
                    message.error(`${file.name} 上传失败：${error instanceof Error ? error.message : "请重试"}`);
                }
            }),
        );
    };
    const removeUpload = (id: string) =>
        setUploads((current) => {
            const target = current.find((item) => item.id === id);
            if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
            return current.filter((item) => item.id !== id);
        });
    const setModeFromHome = (next: HomeMode) => {
        if (next !== "agent" && next !== "image" && next !== "video") return;
        setMode(next);
    };
    const updateModel = (value: string) => useConfigStore.getState().updateConfig(creationMode === "text" ? "textModel" : creationMode === "image" ? "imageModel" : "videoModel", value);
    const setComposerRatio = (value: string) => {
        setRatio(value);
        if (mode === "image") rememberImageSettings({ ratio: value });
        if (mode === "video") rememberVideoSettings({ ratio: value });
    };
    const setComposerSeconds = (value: string) => {
        setSeconds(value);
        rememberVideoSettings({ seconds: value });
    };
    const setComposerQuality = (value: string) => {
        setQuality(value);
        rememberImageSettings({ quality: value });
    };
    const setComposerImageResolution = (value: string) => {
        setImageResolution(value);
        rememberImageSettings({ imageResolution: value });
    };
    const setComposerImageParameters = (value: string) => {
        setImageParameters(value);
        rememberImageSettings({ model: selectedModel, imageParameters: value });
    };
    const setComposerCount = (value: string) => {
        setCount(value);
        rememberImageSettings({ count: value });
    };
    const setComposerVideoQuality = (value: string) => {
        setVideoQuality(value);
        rememberVideoSettings({ videoQuality: value });
    };
    const insertReference = (reference: CreationReference) => {
        const token = `${canvasResourceMentionToken(reference)} `;
        setText((current) => `${current.trimEnd()}${current.trim() ? " " : ""}${token}`);
        window.requestAnimationFrame(() => composerFocusRef.current?.focus());
    };
    const handleReferenceDrop = (drop: CreationReferenceDrop) => {
        if (drop.kind === "files") void addFiles(drop.files);
    };

    const submit = async () => {
        if (launching) return;
        const prompt = text.trim();
        if (!prompt) {
            message.warning(mode === "agent" ? "先写一句故事想法" : "先写下画面描述");
            composerFocusRef.current?.focus();
            return;
        }
        if (!requireLogin()) return;
        if (!canvasHydrated) {
            message.warning("画布还在恢复，请稍候再试");
            return;
        }
        if (uploads.some((item) => item.status === "uploading")) {
            message.warning("素材还在上传，请稍候");
            return;
        }
        if (mode !== "agent" && !selectedModel) {
            message.warning(mode === "video" ? "后台还没有开放视频模型" : "后台还没有开放图片模型");
            return;
        }
        const ready = readyUploads;
        const promptForCanvas = references.reduce((value, reference) => {
            const upload = ready.find((item) => `asset:${item.assetId}` === reference.attachmentId);
            const replacement = mode === "agent" && upload ? `@[asset:${upload.assetId}]` : `@${reference.label}`;
            return value.split(canvasResourceMentionToken(reference)).join(replacement);
        }, prompt);
        setLaunching(true);
        const startedAt = Date.now();
        try {
            if (mode === "agent") useConfigStore.getState().updateConfig("textModel", selectedModel);
            const agentPrompt = mode === "agent" && ready.length ? `${promptForCanvas}\n\n参考素材：${ready.map((item) => `${item.label} @[asset:${item.assetId}]`).join("、")}（已放到画布上）` : promptForCanvas;
            const generationSpec: DramaGenerationSpec | undefined =
                mode === "agent"
                    ? undefined
                    : {
                          model: selectedModel,
                          ratio,
                          resolution: mode === "video" ? videoQuality : imageResolution,
                          seconds: mode === "video" ? Number(seconds) : undefined,
                          count: mode === "image" ? Number(count) || 1 : undefined,
                          quality: mode === "image" ? quality : undefined,
                          imageParameters: mode === "image" ? imageParameters : undefined,
                          transparentBackground: mode === "image" ? config.transparentBackground : undefined,
                      };
            const result = await createDramaCanvas({ title: prompt.slice(0, 24) || "短剧画布", kind: mode, prompt: promptForCanvas, agentPrompt, spec: generationSpec, assetIds: ready.map((item) => item.assetId) });
            if (result.syncError) message.warning("画布已创建，云端同步稍后完成");
            const wait = Math.max(0, (reduced ? 0 : 900) - (Date.now() - startedAt));
            window.setTimeout(() => navigate(result.path, { state: result.state }), wait);
        } catch (error) {
            setLaunching(false);
            message.error(error instanceof Error ? error.message : "进入画布失败，请重试");
        }
    };

    const busy = launching || uploads.some((item) => item.status === "uploading");
    const composerProps = {
        variant: "empty" as const,
        mode: creationMode,
        prompt: text,
        setPrompt: setText,
        busy,
        generationActive: false,
        referenceReplacementBusy: false,
        referenceDropBusy: false,
        onReferenceDrop: handleReferenceDrop,
        attachments,
        maxReferences: creationMode === "image" ? imageProfile.references.maxImages : creationMode === "video" ? videoProfile.references.maxImages + videoProfile.references.maxVideos + videoProfile.references.maxAudios : 6,
        references,
        onRemoveAttachment: (id: string) => {
            const assetId = id.startsWith("asset:") ? id.slice("asset:".length) : id;
            const upload = uploads.find((item) => item.assetId === assetId);
            if (upload) removeUpload(upload.id);
        },
        onClearAttachments: () => uploads.forEach((item) => removeUpload(item.id)),
        onClearComposer: () => {
            setText("");
            uploads.forEach((item) => removeUpload(item.id));
        },
        onReorderAttachments: (next: CreationAttachment[]) => {
            const orderedAssets = next.map((item) => item.id.replace(/^asset:/, ""));
            setUploads((current) => [...current].sort((left, right) => orderedAssets.indexOf(left.assetId || "") - orderedAssets.indexOf(right.assetId || "")));
        },
        onReplaceAttachment: () => undefined,
        onReplaceReferenceFiles: (_id: string, files: File[]) => {
            void addFiles(files);
        },
        onOpenLibrary: () => {
            if (requireLogin()) fileInput.current?.click();
        },
        onModeChange: (next: CreationMode) => {
            if (next === "text" || next === "image" || next === "video") setModeFromHome(next === "text" ? "agent" : next);
        },
        model: selectedModel,
        modelRequirements,
        imageProfile,
        videoProfile,
        config: generationConfig,
        onModelChange: updateModel,
        ratio,
        setRatio: setComposerRatio,
        seconds,
        setSeconds: setComposerSeconds,
        quality,
        setQuality: setComposerQuality,
        imageResolution,
        setImageResolution: setComposerImageResolution,
        imageParameters,
        setImageParameters: setComposerImageParameters,
        setTransparentBackground: (value: string) => useConfigStore.getState().updateConfig("transparentBackground", value),
        videoQuality,
        setVideoQuality: setComposerVideoQuality,
        count,
        setCount: setComposerCount,
        textStreaming,
        setTextStreaming: () => undefined,
        textThinkingLevels,
        textThinkingLevel,
        textThinkingRequest,
        setTextThinkingLevel: (value: ThinkingRequest) => setTextThinkingRequest(value),
        promptOptimizerProvider: null,
        composerFocusRef,
        onPromptFocus: () => undefined,
        onSubmit: () => void submit(),
        home: {
            modeMenu: <HomeModeMenu value={toHomeMode(mode)} onChange={setModeFromHome} disabled={busy} thread />,
            trailingControls: (
                <>
                    {mode === "agent" ? (
                        <HomeSkillsButton
                            skills={addedSkills}
                            loading={Boolean(userId) && !addedSkills.length && skillsRequestedRef.current}
                            onOpen={() => {
                                if (requireLogin()) loadAddedSkills();
                            }}
                            onPick={(skill) => {
                                const reference = buildSkillMentionReferences([skill])[0];
                                if (reference) insertReference(reference);
                            }}
                            disabled={busy}
                        />
                    ) : null}
                    <HomeMentionButton
                        references={references}
                        onPick={insertReference}
                        onCreateSubject={() => {
                            if (requireLogin()) fileInput.current?.click();
                        }}
                        disabled={busy}
                    />
                </>
            ),
            showTextStreaming: false,
        },
    };

    return (
        <>
            <div className="creation-home dr-composer dr-shared-composer" data-launching={launching || undefined}>
                <input
                    ref={fileInput}
                    type="file"
                    hidden
                    multiple
                    accept={creationMode === "image" ? "image/*" : "image/*,video/*,audio/*"}
                    onChange={(event) => {
                        const files = Array.from(event.target.files || []);
                        event.target.value = "";
                        if (files.length) void addFiles(files);
                    }}
                />
                {uploads.filter((item) => item.status !== "done").length ? (
                    <div className="dr-upload-status" role="status">
                        {uploads
                            .filter((item) => item.status !== "done")
                            .map((item) => (
                                <span key={item.id} data-error={item.status === "error" || undefined}>
                                    {item.status === "uploading" ? <LoaderCircle className="size-3 animate-spin" /> : item.kind === "audio" ? <Music2 className="size-3" /> : null}
                                    {item.label} · {item.status === "uploading" ? "上传中" : "上传失败"}
                                    <button type="button" aria-label="移除素材" onClick={() => removeUpload(item.id)}>
                                        <X className="size-3" />
                                    </button>
                                </span>
                            ))}
                    </div>
                ) : null}
                <div className="creation-empty-composer">
                    <CreationComposer {...composerProps} />
                </div>
            </div>
            {launching ? createPortal(<LaunchOverlay mode={mode} canvas reduced={Boolean(reduced)} />, document.body) : null}
        </>
    );
}

/** 发送后的进入动效：点阵画布从中心展开、节点连线依次亮起，然后切到画布页。 */
function LaunchOverlay({ mode, canvas, reduced }: { mode: DramaMode; canvas: boolean; reduced: boolean }) {
    const label = !canvas ? "正在打开短剧对话" : mode === "agent" ? "画布助手正在接手你的故事" : mode === "video" ? "正在进入画布生成视频" : "正在进入画布生成图片";
    return (
        <motion.div className="dr-launch ms-scope" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduced ? 0 : 0.25 }}>
            <motion.div className="dr-launch-grid" initial={reduced ? false : { scale: 0.4, opacity: 0, rotateX: 40 }} animate={{ scale: 1, opacity: 1, rotateX: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
            <svg className="dr-launch-nodes" viewBox="0 0 400 200" aria-hidden>
                {["M80 60 C140 60 140 100 200 100", "M80 140 C140 140 140 100 200 100", "M260 100 C300 100 300 60 330 60", "M260 100 C300 100 300 140 330 140"].map((d, index) => (
                    <motion.path key={d} d={d} initial={reduced ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ delay: 0.15 + index * 0.1, duration: 0.5 }} />
                ))}
                {[
                    [30, 44, 50, 32],
                    [30, 124, 50, 32],
                    [200, 80, 60, 40],
                    [330, 44, 50, 32],
                    [330, 124, 50, 32],
                ].map(([x, y, w, h], index) => (
                    <motion.rect
                        key={index}
                        x={x}
                        y={y}
                        width={w}
                        height={h}
                        rx={9}
                        initial={reduced ? false : { opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.1 + index * 0.08, type: "spring", stiffness: 320, damping: 22 }}
                        style={{ transformOrigin: `${x + w / 2}px ${y + h / 2}px` }}
                    />
                ))}
            </svg>
            <motion.div className="dr-launch-text" initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
                <span className="dr-launch-orb" />
                {label}
                <span className="dr-launch-dots">
                    <i />
                    <i />
                    <i />
                </span>
            </motion.div>
        </motion.div>
    );
}
