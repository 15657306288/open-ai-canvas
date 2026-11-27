import { useRef, useState } from "react";
import { App } from "antd";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUp, LoaderCircle, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { createCanvasNode } from "@/lib/canvas/canvas-project-domain";
import { getActiveUserScope } from "@/lib/user-scope";
import { loadCanvasProjectPage } from "@/lib/workspace-route-modules";
import { workspacePath } from "@/lib/workspace-routes";
import { trackSiteTrafficAction } from "@/services/site-traffic";
import { createCanvasProjectWithRemoteSync } from "@/services/user-data-sync";
import { canvasDraftNavigationState, flushCanvasStorePersistence, useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useUserStore } from "@/stores/use-user-store";
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData } from "@/types/canvas";
import { CreationRecentCanvases } from "../creation-recent-canvases";

type CanvasSeed = {
    nodes: CanvasNodeData[];
    connections: CanvasConnection[];
};

type CanvasTemplate = {
    key: string;
    title: string;
    image: string;
    video?: string;
    build: () => CanvasSeed;
};

function linkNodes(from: CanvasNodeData, to: CanvasNodeData): CanvasConnection {
    return { id: `edge-${from.id}-${to.id}`, fromNodeId: from.id, toNodeId: to.id };
}

/** 视频创作模板：剧本文本 → 关键帧图片 → 视频镜头，三节点串联。 */
function buildVideoStarterSeed(): CanvasSeed {
    const script = createCanvasNode(
        CanvasNodeType.Text,
        { x: 0, y: 0 },
        { content: "【镜头 1】黄昏的海边网球场，少女坐在长椅上翻阅报纸，海风吹动纸页。\n景别：中景，缓慢推近。\n情绪：安静、怀旧。" },
    );
    const frame = createCanvasNode(
        CanvasNodeType.Image,
        { x: 460, y: 0 },
        { prompt: "黄昏海边网球场，少女坐在长椅上读报纸，胶片质感，暖色逆光，电影感构图" },
    );
    const shot = createCanvasNode(
        CanvasNodeType.Video,
        { x: 920, y: 0 },
        { prompt: "镜头缓慢推近，海风吹动报纸与发丝，夕阳光斑闪烁" },
    );
    return {
        nodes: [script, frame, shot],
        connections: [linkNodes(script, frame), linkNodes(frame, shot)],
    };
}

/** 图像创作模板：一段创意描述分发到两张不同风格的图片节点，便于对比出图。 */
function buildImageStarterSeed(): CanvasSeed {
    const brief = createCanvasNode(
        CanvasNodeType.Text,
        { x: 0, y: 120 },
        { content: "创意：一只陶瓷质感的大象雕塑站在极简展台上，蓝色渐变背景，产品海报风格。" },
    );
    const studio = createCanvasNode(
        CanvasNodeType.Image,
        { x: 460, y: 0 },
        { prompt: "陶瓷大象雕塑，极简展台，蓝色渐变背景，柔和棚拍光，产品海报" },
    );
    const poster = createCanvasNode(
        CanvasNodeType.Image,
        { x: 460, y: 380 },
        { prompt: "陶瓷大象雕塑，杂志封面排版，留白，高级感海报设计" },
    );
    return {
        nodes: [brief, studio, poster],
        connections: [linkNodes(brief, studio), linkNodes(brief, poster)],
    };
}

const STARTER_TEMPLATES: readonly CanvasTemplate[] = [
    {
        key: "video",
        title: "视频创作模板",
        image: "/login-showcase/video.webp",
        video: "/login-showcase/video.mp4",
        build: buildVideoStarterSeed,
    },
    {
        key: "image",
        title: "图像创作模板",
        image: "/login-showcase/product.webp",
        video: "/login-showcase/product.mp4",
        build: buildImageStarterSeed,
    },
];

export function HomeCanvasPanel({ onRequireLogin }: { onRequireLogin: () => void }) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const navigate = useNavigate();
    const reducedMotion = useReducedMotion();
    const userId = useUserStore((state) => state.user?.id);
    const canvasHydrated = useCanvasStore((state) => state.hydrated);
    const [busyKey, setBusyKey] = useState("");
    const [prompt, setPrompt] = useState("");
    const lockRef = useRef(false);

    const preloadCanvas = () => {
        void loadCanvasProjectPage().catch(() => undefined);
    };

    const createBlankCanvas = () => {
        if (!userId) {
            onRequireLogin();
            return;
        }
        if (!canvasHydrated || lockRef.current) return;
        lockRef.current = true;
        setBusyKey("new");
        trackSiteTrafficAction("new_canvas");
        const scope = getActiveUserScope();
        try {
            const id = useCanvasStore.getState().createDraftProject(t("create.recent.untitledCanvas"));
            if (getActiveUserScope() !== scope || useUserStore.getState().user?.id !== userId) return;
            navigate(workspacePath(`/canvas/${encodeURIComponent(id)}`), { state: canvasDraftNavigationState(id) });
        } catch (error) {
            if (getActiveUserScope() === scope) {
                message.error(error instanceof Error ? error.message : t("create.recent.createFailed"));
            }
        } finally {
            lockRef.current = false;
            setBusyKey("");
        }
    };

    const createSeededCanvas = async (key: string, title: string, seed: CanvasSeed, openAgent = false) => {
        if (!userId) {
            onRequireLogin();
            return;
        }
        if (!canvasHydrated || lockRef.current) return;
        lockRef.current = true;
        setBusyKey(key);
        trackSiteTrafficAction("new_canvas");
        const scope = getActiveUserScope();
        try {
            const { id, syncError } = await createCanvasProjectWithRemoteSync(title, undefined, seed);
            await flushCanvasStorePersistence();
            if (getActiveUserScope() !== scope || useUserStore.getState().user?.id !== userId) return;
            if (syncError) message.warning(t("create.recent.syncPending"));
            navigate(workspacePath(`/canvas/${encodeURIComponent(id)}${openAgent ? "?agent=1" : ""}`));
        } catch (error) {
            if (getActiveUserScope() === scope) {
                message.error(error instanceof Error ? error.message : t("create.recent.createFailed"));
            }
        } finally {
            lockRef.current = false;
            setBusyKey("");
        }
    };

    const submitQuickAgentPrompt = () => {
        const text = prompt.trim();
        if (!text) return;
        const note = createCanvasNode(CanvasNodeType.Text, { x: 0, y: 0 }, { content: text });
        const title = text.slice(0, 24) || t("create.agentEntry.canvasTitle");
        void createSeededCanvas("agent", title, { nodes: [note], connections: [] }, true);
    };

    const disabled = Boolean(userId) && !canvasHydrated;
    const canSendPrompt = Boolean(prompt.trim()) && !busyKey && !disabled;

    return (
        <motion.div
            className="yc-home-canvas-panel"
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
            <div className="yc-home-canvas-cards">
                <button
                    type="button"
                    className="yc-home-canvas-new"
                    disabled={disabled || Boolean(busyKey)}
                    onClick={createBlankCanvas}
                    onPointerEnter={preloadCanvas}
                    onFocus={preloadCanvas}
                >
                    <CanvasNodesArt />
                    <span className="yc-home-canvas-new-icon" aria-hidden="true">
                        {busyKey === "new" ? <LoaderCircle className="animate-spin" /> : <Plus />}
                    </span>
                    <span className="yc-home-canvas-new-label">{busyKey === "new" ? t("create.recent.creating") : "新建自由画布"}</span>
                </button>
                {STARTER_TEMPLATES.map((template) => (
                    <CanvasTemplateCard
                        key={template.key}
                        template={template}
                        busy={busyKey === template.key}
                        disabled={disabled || Boolean(busyKey)}
                        onPreload={preloadCanvas}
                        onOpen={() => void createSeededCanvas(template.key, template.title, template.build())}
                    />
                ))}
            </div>

            <div className="yc-home-canvas-prompt">
                <input
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            submitQuickAgentPrompt();
                        }
                    }}
                    placeholder="输入一句话创意，新建画布并唤起 Agent…"
                    aria-label="输入一句话创意，新建画布并唤起 Agent"
                    disabled={busyKey === "agent" || disabled}
                />
                <button
                    type="button"
                    className={`yc-home-send-orb${busyKey === "agent" ? " is-busy" : ""}${canSendPrompt ? " is-ready" : ""}`}
                    disabled={!canSendPrompt}
                    onClick={submitQuickAgentPrompt}
                    aria-label="新建画布并唤起 Agent"
                    title="新建画布并唤起 Agent"
                >
                    {busyKey === "agent" ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
                </button>
            </div>

            <CreationRecentCanvases onRequireLogin={onRequireLogin} />
        </motion.div>
    );
}

function CanvasTemplateCard({
    template,
    busy,
    disabled,
    onPreload,
    onOpen,
}: {
    template: CanvasTemplate;
    busy: boolean;
    disabled: boolean;
    onPreload: () => void;
    onOpen: () => void;
}) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const reducedMotion = useReducedMotion();

    const startPreview = () => {
        onPreload();
        if (videoRef.current && !reducedMotion) {
            void videoRef.current.play().catch(() => undefined);
        }
    };

    const stopPreview = () => {
        if (videoRef.current) {
            videoRef.current.pause();
            try {
                videoRef.current.currentTime = 0;
            } catch {
                // ignore seek before ready
            }
        }
    };

    return (
        <button
            type="button"
            className="yc-home-canvas-template"
            disabled={disabled}
            onClick={onOpen}
            onMouseEnter={startPreview}
            onMouseLeave={stopPreview}
            onFocus={startPreview}
            onBlur={stopPreview}
        >
            <img src={template.image} alt="" loading="lazy" decoding="async" />
            {template.video ? <video ref={videoRef} src={template.video} muted loop playsInline preload="none" /> : null}
            <span className="yc-home-canvas-template-shade" aria-hidden="true" />
            <em className="yc-home-canvas-template-tag">模板</em>
            <strong>
                {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                {template.title}
            </strong>
        </button>
    );
}

/** 新建自由画布背景装饰：节点与连线在悬停时流动浮起。 */
function CanvasNodesArt() {
    return (
        <svg className="yc-home-canvas-art" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path className="yc-home-canvas-wire" d="M92 62 C150 62 150 110 206 110" />
            <path className="yc-home-canvas-wire is-b" d="M92 146 C150 146 150 110 206 110" />
            <path className="yc-home-canvas-wire is-c" d="M266 110 C300 110 300 70 330 70" />
            <rect className="yc-home-canvas-node is-1" x="32" y="44" width="60" height="36" rx="9" />
            <rect className="yc-home-canvas-node is-2" x="32" y="128" width="60" height="36" rx="9" />
            <rect className="yc-home-canvas-node is-3" x="206" y="88" width="60" height="44" rx="10" />
            <rect className="yc-home-canvas-node is-4" x="330" y="52" width="48" height="36" rx="9" />
            <circle className="yc-home-canvas-port" cx="92" cy="62" r="3" />
            <circle className="yc-home-canvas-port" cx="92" cy="146" r="3" />
            <circle className="yc-home-canvas-port" cx="206" cy="110" r="3" />
            <circle className="yc-home-canvas-port" cx="266" cy="110" r="3" />
            <circle className="yc-home-canvas-port" cx="330" cy="70" r="3" />
        </svg>
    );
}
