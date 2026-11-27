import { ApiError, compactApiParams, http } from "@/services/api/request";
import { resourceFileUrl } from "@/services/api/resources";
import { GenerationTaskTerminalError, queryGenerationTask, type GenerationTask } from "@/services/api/task-center";
import { generationErrorMessage } from "@/lib/generation-error";
import type {
    AIVideoTemplateAdminInput,
    AIVideoTemplateAdminListResponse,
    AIVideoTemplateDetail,
    AIVideoTemplateGenerationInput,
    AIVideoTemplatePageResponse,
    AIVideoTemplateQuote,
    TaskPriceConfirmation,
} from "@/types/ai-video-template";

export type { TaskPriceConfirmation };

export type ListTemplatesParams = {
    period?: "all" | "today" | "week" | "month";
    category?: string;
    sort?: "hot" | "new" | "plays";
    q?: string;
    cursor?: string;
    limit?: number;
    locale?: string;
};

export type AdminListTemplatesParams = {
    q?: string;
    category?: string;
    enabled?: "all" | "true" | "false";
};

const detailCache = new Map<string, AIVideoTemplateDetail>();
const detailRequests = new Map<string, Promise<AIVideoTemplateDetail>>();

export function clearAIVideoTemplateCache(slug?: string) {
    if (!slug) {
        detailCache.clear();
        return;
    }
    const prefix = `${slug}:`;
    for (const key of detailCache.keys()) {
        if (key.startsWith(prefix)) detailCache.delete(key);
    }
}

export async function listAIVideoTemplates(params: ListTemplatesParams = {}, signal?: AbortSignal): Promise<AIVideoTemplatePageResponse> {
    const query = compactApiParams({
        category: params.category && params.category !== "all" ? params.category : undefined,
        sort: params.sort,
        period: params.period && params.period !== "all" ? params.period : undefined,
        q: params.q?.trim() || undefined,
        cursor: params.cursor,
        limit: params.limit ?? 24,
        locale: params.locale || "zh-CN",
    });
    const res = await http.get<AIVideoTemplatePageResponse>("/ai-video-templates", {
        params: query,
        signal,
        session: "public",
    });
    return {
        items: Array.isArray(res?.items) ? res.items : [],
        total: res?.total,
        nextCursor: res?.nextCursor,
        directory: res?.directory,
    };
}

export async function getAIVideoTemplate(slug: string, locale = "zh-CN", signal?: AbortSignal): Promise<AIVideoTemplateDetail> {
    const cacheKey = `${slug}:${locale}`;
    const cached = detailCache.get(cacheKey);
    if (cached) return cached;

    let pending = detailRequests.get(cacheKey);
    if (!pending) {
        pending = http
            .get<AIVideoTemplateDetail>(`/ai-video-templates/${encodeURIComponent(slug)}`, {
                params: { locale },
                session: "public",
            })
            .then((res) => {
                if (res && res.slug) detailCache.set(cacheKey, res);
                return res;
            })
            .finally(() => {
                detailRequests.delete(cacheKey);
            });
        detailRequests.set(cacheKey, pending);
    }

    if (!signal) return pending;
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    return new Promise<AIVideoTemplateDetail>((resolve, reject) => {
        const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", onAbort, { once: true });
        pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
    });
}

export async function getAIVideoTemplateQuote(
    slug: string,
    params: { clipId: string; resolution: string; model?: string; imageCount?: number },
    signal?: AbortSignal,
): Promise<AIVideoTemplateQuote> {
    const raw = await http.get<Partial<AIVideoTemplateQuote>>(`/ai-video-templates/${encodeURIComponent(slug)}/quote`, {
        params: compactApiParams({
            clipId: params.clipId,
            resolution: params.resolution,
            model: params.model,
            imageCount: params.imageCount && params.imageCount > 0 ? params.imageCount : undefined,
        }),
        signal,
        session: "public",
    });

    const durationMs = typeof raw?.durationMs === "number" && raw.durationMs > 0 ? raw.durationMs : undefined;
    const durationSeconds = typeof raw?.seconds === "number" && raw.seconds > 0
        ? raw.seconds
        : typeof raw?.durationSeconds === "number" && raw.durationSeconds > 0
          ? raw.durationSeconds
          : durationMs
            ? durationMs / 1000
            : 0;
    const amountMicrocredits = typeof raw?.amountMicrocredits === "number" && Number.isFinite(raw.amountMicrocredits) ? raw.amountMicrocredits : undefined;
    const totalCredits =
        typeof raw?.amountCredits === "number" && raw.amountCredits > 0
            ? raw.amountCredits
            : typeof raw?.totalCredits === "number" && raw.totalCredits > 0
              ? raw.totalCredits
              : amountMicrocredits !== undefined && amountMicrocredits > 0
                ? amountMicrocredits / 1_000_000
                : 0;
    const creditsPerSecond =
        typeof raw?.pricePerSecondCredits === "number" && raw.pricePerSecondCredits > 0
            ? raw.pricePerSecondCredits
            : typeof raw?.creditsPerSecond === "number" && raw.creditsPerSecond > 0
              ? raw.creditsPerSecond
              : typeof raw?.pricePerSecondMicrocredits === "number" && raw.pricePerSecondMicrocredits > 0
                ? raw.pricePerSecondMicrocredits / 1_000_000
                : 0;

    // 仅当后端明确给出可用报价时标记 available = true；绝不在前端估算或捏造价格。
    const available = raw?.available !== false && totalCredits > 0;

    return {
        ...raw,
        available,
        reason: raw?.reason,
        model: raw?.model || params.model,
        modelLabel: raw?.modelLabel,
        clipId: raw?.clipId || params.clipId,
        resolution: raw?.resolution?.trim() || params.resolution || "720p",
        durationSeconds,
        durationMs,
        creditsPerSecond,
        totalCredits,
        amountMicrocredits,
    };
}

/**
 * 校验并构建生成提交体：确保 images 只包含已上传资源 ID，绝不发送 data: / blob: URL，
 * 并将补充说明限制在 200 个字符以内。
 */
export function buildAIVideoTemplateGenerationBody(input: AIVideoTemplateGenerationInput): {
    replacement?: string;
    model?: string;
    clipId: string;
    images: string[];
    mode: "A" | "B";
    optionIds: string[];
    scene?: string;
    extra?: string;
    resolution: string;
    locale?: string;
    priceConfirmation?: TaskPriceConfirmation;
} {
    if (!input.clipId) throw new Error("请先选择参考视频片段");
    if (!Array.isArray(input.images) || input.images.length === 0) {
        throw new Error("请至少上传一张参考图片");
    }

    for (const img of input.images) {
        if (!img || typeof img !== "string") {
            throw new Error("图片资源标识无效");
        }
        if (img.startsWith("data:") || img.startsWith("blob:")) {
            throw new Error("请先等待图片上传完成后再生成");
        }
    }

    const mode: "A" | "B" = input.mode === "scene_match" || input.mode === "B" ? "B" : "A";
    const extra = input.extra ? Array.from(input.extra.trim()).slice(0, 200).join("") : undefined;
    const scene = input.scene ? input.scene.trim() : undefined;
    const rawOptions = Array.isArray(input.optionIds) ? input.optionIds : [];
    const optionIds = mode === "B" ? rawOptions.filter((id) => id !== "keep-background-light") : rawOptions;

    return {
        clipId: input.clipId,
        ...(input.replacement ? { replacement: input.replacement } : {}),
        ...(input.model ? { model: input.model } : {}),
        images: input.images,
        mode,
        optionIds,
        ...(scene ? { scene } : {}),
        ...(extra ? { extra } : {}),
        resolution: input.resolution?.trim() || "720p",
        ...(input.locale ? { locale: input.locale } : {}),
        ...(input.priceConfirmation ? { priceConfirmation: input.priceConfirmation } : {}),
    };
}

export async function quoteAIVideoTemplateGeneration(
    slug: string,
    input: AIVideoTemplateGenerationInput,
    signal?: AbortSignal,
): Promise<TaskPriceConfirmation> {
    const body = buildAIVideoTemplateGenerationBody(input);
    return http.post<TaskPriceConfirmation>(`/ai-video-templates/${encodeURIComponent(slug)}/generations/quote`, body, { signal });
}

export async function createAIVideoTemplateGeneration(
    slug: string,
    input: AIVideoTemplateGenerationInput,
    signal?: AbortSignal,
): Promise<GenerationTask> {
    const body = buildAIVideoTemplateGenerationBody(input);
    const result = await http.post<GenerationTask | { task: GenerationTask }>(`/ai-video-templates/${encodeURIComponent(slug)}/generations`, body, { signal });
    const task = "task" in result && result.task ? result.task : (result as GenerationTask);
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("wallet:updated"));
    }
    return task;
}

export function extractTaskVideoUrl(task: GenerationTask): string | null {
    if (task.resultJson) {
        try {
            const parsed = JSON.parse(task.resultJson) as {
                video?: { dataUrl?: string; url?: string; storageKey?: string } | string;
                videoUrl?: string;
                url?: string;
                storageKey?: string;
            };
            if (parsed && typeof parsed === "object") {
                if (typeof parsed.video === "string" && parsed.video.trim()) return parsed.video.trim();
                if (parsed.video && typeof parsed.video === "object") {
                    if (parsed.video.url) return parsed.video.url;
                    if (parsed.video.dataUrl) return parsed.video.dataUrl;
                    if (parsed.video.storageKey) {
                        const id = parsed.video.storageKey.replace(/^resource:/, "").trim();
                        if (id) return resourceFileUrl(id);
                    }
                }
                if (typeof parsed.videoUrl === "string" && parsed.videoUrl.trim()) return parsed.videoUrl.trim();
                if (typeof parsed.url === "string" && parsed.url.trim()) return parsed.url.trim();
                if (typeof parsed.storageKey === "string" && parsed.storageKey.trim()) {
                    const id = parsed.storageKey.replace(/^resource:/, "").trim();
                    if (id) return resourceFileUrl(id);
                }
            }
        } catch {
            // 忽略 JSON 解析异常，继续尝试其他字段。
        }
    }
    if (task.previewUrl && (task.previewKind === "video" || !task.previewKind)) {
        return task.previewUrl;
    }
    const videoOutput = task.outputs?.find((output) => output.mediaType === "video");
    if (videoOutput?.materializedAssetId) {
        return resourceFileUrl(videoOutput.materializedAssetId);
    }
    return null;
}

export async function pollGenerationTaskUntilDone(
    taskId: string,
    options?: {
        signal?: AbortSignal;
        intervalMs?: number;
        onProgress?: (progress: number, task: GenerationTask) => void;
    },
): Promise<GenerationTask> {
    const intervalMs = options?.intervalMs ?? 1800;
    let consecutiveFailures = 0;

    while (!options?.signal?.aborted) {
        let task: GenerationTask;
        try {
            task = await queryGenerationTask(taskId, { signal: options?.signal });
            consecutiveFailures = 0;
        } catch (error) {
            if (options?.signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
                throw new DOMException("Aborted", "AbortError");
            }
            if (error instanceof ApiError && !error.retryable) throw error;
            consecutiveFailures += 1;
            if (consecutiveFailures >= 5) throw error;
            await waitDelay(intervalMs, options?.signal);
            continue;
        }

        options?.onProgress?.(task.progress ?? 0, task);

        if (task.status === "succeeded") {
            if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("wallet:updated", { detail: { reason: "usage" } }));
            }
            return task;
        }

        if (task.status === "failed" || task.status === "cancelled") {
            if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("wallet:updated", { detail: { reason: "usage" } }));
            }
            const message = task.error ? generationErrorMessage(task.error) : task.status === "cancelled" ? "生成任务已取消" : "视频生成失败，请稍后重试";
            throw new GenerationTaskTerminalError(message, task);
        }

        await waitDelay(intervalMs, options?.signal);
    }

    throw new DOMException("Aborted", "AbortError");
}

function waitDelay(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

export function prefetchAIVideoTemplate(slug: string, locale = "zh-CN"): void {
    void getAIVideoTemplate(slug, locale)
        .then((detail) => {
            const cover = detail.clips?.[0]?.coverUrl || detail.coverUrl;
            if (cover && typeof window !== "undefined") {
                const img = new Image();
                img.src = cover;
            }
        })
        .catch(() => {
            // 预加载失败不影响正常浏览。
        });
}

/* ==================== 后台管理接口 ==================== */

function unwrapTemplateDetail(payload: AIVideoTemplateDetail | { template: AIVideoTemplateDetail }): AIVideoTemplateDetail {
    return "template" in payload && payload.template ? payload.template : (payload as AIVideoTemplateDetail);
}

export async function adminListAIVideoTemplates(
    params: AdminListTemplatesParams = {},
    signal?: AbortSignal,
): Promise<AIVideoTemplateAdminListResponse> {
    const query = compactApiParams({
        q: params.q?.trim() || undefined,
        category: params.category && params.category !== "all" ? params.category : undefined,
        enabled: params.enabled && params.enabled !== "all" ? params.enabled : undefined,
    });
    const res = await http.get<AIVideoTemplateAdminListResponse | { templates?: AIVideoTemplateDetail[]; total?: number } | AIVideoTemplateDetail[]>("/admin/ai-video-templates", {
        params: query,
        signal,
    });
    if (Array.isArray(res)) {
        return { items: res, total: res.length };
    }
    const items = "items" in res && Array.isArray(res.items) ? res.items : "templates" in res && Array.isArray(res.templates) ? res.templates : [];
    const total = typeof res.total === "number" ? res.total : items.length;
    return { items, total };
}

export async function adminCreateAIVideoTemplate(input: AIVideoTemplateAdminInput): Promise<AIVideoTemplateDetail> {
    const res = await http.post<AIVideoTemplateDetail | { template: AIVideoTemplateDetail }>("/admin/ai-video-templates", input);
    const template = unwrapTemplateDetail(res);
    clearAIVideoTemplateCache(template.slug);
    return template;
}

export async function adminUpdateAIVideoTemplate(slug: string, input: Partial<AIVideoTemplateAdminInput>): Promise<AIVideoTemplateDetail> {
    const res = await http.put<AIVideoTemplateDetail | { template: AIVideoTemplateDetail }>(`/admin/ai-video-templates/${encodeURIComponent(slug)}`, input);
    const template = unwrapTemplateDetail(res);
    clearAIVideoTemplateCache(slug);
    if (template.slug && template.slug !== slug) clearAIVideoTemplateCache(template.slug);
    return template;
}

export async function adminSetAIVideoTemplateEnabled(slug: string, enabled: boolean): Promise<AIVideoTemplateDetail | { slug: string; enabled: boolean }> {
    const res = await http.patch<AIVideoTemplateDetail | { template: AIVideoTemplateDetail } | { slug: string; enabled: boolean }>(
        `/admin/ai-video-templates/${encodeURIComponent(slug)}/enabled`,
        { enabled },
    );
    clearAIVideoTemplateCache(slug);
    if ("template" in res) {
        return res.template;
    }
    return res;
}

export async function adminDeleteAIVideoTemplate(slug: string): Promise<void> {
    await http.delete<unknown>(`/admin/ai-video-templates/${encodeURIComponent(slug)}`);
    clearAIVideoTemplateCache(slug);
}
