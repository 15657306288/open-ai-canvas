import { compactApiParams, http } from "@/services/api/request";

export const HOME_WORK_CATEGORIES = [
    "精选画布",
    "专业影视",
    "短剧与漫剧",
    "商业广告",
    "电商视觉",
    "动漫游戏",
    "生活美学",
] as const;

export type HomeWorkCategory = (typeof HOME_WORK_CATEGORIES)[number];

export type PublicHomeWork = {
    id: string;
    title: string;
    description: string;
    category: string;
    coverUrl: string;
    videoUrl: string;
    authorName: string;
    authorAvatar: string;
    cloneCount: number;
    hasCanvas: boolean;
    updatedAt: string;
};

export type PublicHomeWorksResponse = {
    items: PublicHomeWork[];
    categories: string[];
};

export type AdminHomeWork = {
    id: string;
    canvasProjectId: string;
    sourceUserId: string;
    title: string;
    description: string;
    category: string;
    coverUrl: string;
    videoUrl: string;
    authorName: string;
    authorAvatar: string;
    sortOrder: number;
    enabled: boolean;
    cloneCount: number;
    hasCanvas: boolean;
    createdBy: string;
    createdAt: string;
    updatedAt: string;
};

export type AdminHomeWorksResponse = {
    items: AdminHomeWork[];
    categories: string[];
};

export type AdminHomeWorkInput = {
    canvasProjectId?: string;
    title: string;
    description?: string;
    category: string;
    coverUrl?: string;
    videoUrl?: string;
    authorName?: string;
    authorAvatar?: string;
    sortOrder?: number;
    enabled?: boolean;
};

export type AdminHomeWorkCandidate = {
    canvasProjectId: string;
    title: string;
    userId: string;
    ownerUsername: string;
    ownerDisplayName: string;
    nodeCount: number;
    coverPreviewUrl: string;
    videoPreviewUrl: string;
    firstImageResourceId: string;
    firstVideoResourceId: string;
    updatedAt: string;
};

export type CloneHomeWorkResult = {
    projectId: string;
    title: string;
};

export async function listPublicHomeWorks(params: { category?: string; q?: string } = {}, signal?: AbortSignal): Promise<PublicHomeWorksResponse> {
    const query = compactApiParams({
        category: params.category && params.category !== "全部" ? params.category : undefined,
        q: params.q?.trim() || undefined,
    });
    const res = await http.get<PublicHomeWorksResponse>("/public/home-works", {
        params: query,
        signal,
        session: "public",
    });
    return {
        items: Array.isArray(res?.items) ? res.items : [],
        categories: Array.isArray(res?.categories) && res.categories.length > 0 ? res.categories : [...HOME_WORK_CATEGORIES],
    };
}

export async function cloneHomeWork(workId: string): Promise<CloneHomeWorkResult> {
    return http.post<CloneHomeWorkResult>(`/home-works/${encodeURIComponent(workId)}/clone`, {});
}

export async function adminListHomeWorks(signal?: AbortSignal): Promise<AdminHomeWorksResponse> {
    const res = await http.get<AdminHomeWorksResponse>("/admin/home-works", { signal });
    return {
        items: Array.isArray(res?.items) ? res.items : [],
        categories: Array.isArray(res?.categories) && res.categories.length > 0 ? res.categories : [...HOME_WORK_CATEGORIES],
    };
}

export async function adminSearchHomeWorkCandidates(params: { q?: string; limit?: number } = {}, signal?: AbortSignal): Promise<AdminHomeWorkCandidate[]> {
    const query = compactApiParams({
        q: params.q?.trim() || undefined,
        limit: params.limit ?? 30,
    });
    const res = await http.get<{ items: AdminHomeWorkCandidate[] }>("/admin/home-works/candidates", {
        params: query,
        signal,
    });
    return Array.isArray(res?.items) ? res.items : [];
}

export async function adminCreateHomeWork(input: AdminHomeWorkInput): Promise<AdminHomeWork> {
    return http.post<AdminHomeWork>("/admin/home-works", input);
}

export async function adminUpdateHomeWork(id: string, input: AdminHomeWorkInput): Promise<AdminHomeWork> {
    return http.put<AdminHomeWork>(`/admin/home-works/${encodeURIComponent(id)}`, input);
}

export async function adminSetHomeWorkEnabled(id: string, enabled: boolean): Promise<AdminHomeWork> {
    return http.patch<AdminHomeWork>(`/admin/home-works/${encodeURIComponent(id)}/enabled`, { enabled });
}

export async function adminDeleteHomeWork(id: string): Promise<{ id: string; deleted: boolean }> {
    return http.delete<{ id: string; deleted: boolean }>(`/admin/home-works/${encodeURIComponent(id)}`);
}
