export type HeatStage = "rising" | "peak" | "past" | "cooling" | "new";

export type AIVideoTemplateCard = {
    slug: string;
    title: string;
    headline?: string;
    categories: string[];
    heatStage: HeatStage;
    plays: number;
    likes: number;
    newToday: boolean;
    publishedAt?: string;
    coverUrl: string;
    previewUrl: string;
    aspectRatio: string;
    attribution?: string;
    attributionUrl?: string;
    enabled?: boolean;
    sortOrder?: number;
    defaultModel?: string;
    isBuiltin?: boolean;
};

export type AIVideoTemplateClip = {
    id: string;
    title: string;
    plays: number;
    likes: number;
    durationMs: number;
    width: number;
    height: number;
    coverUrl: string;
    previewUrl: string;
    fullUrl: string;
    uploadDate?: string;
};

export type AIVideoTemplateSlot = {
    name: string;
    kind: string;
    required: boolean;
    label?: string;
    labelKey?: string;
    index?: number;
    replacementDefault?: string;
    replacementChoices?: string[];
};

export type AIVideoTemplateOption = {
    id: string;
    label?: string;
    labelKey: string;
    group?: string;
};

export type AIVideoTemplateQA = {
    question: string;
    answer: string;
};

export type TemplateTimelineNode = {
    date: string;
    label: string;
    detail: string;
    sourceUrl?: string;
};

export type TemplateContentSection = {
    id: string;
    question: string;
    answer: string;
    points?: string[];
    steps?: string[];
};

export type TemplateOriginalPost = {
    creator?: string;
    date?: string;
    url?: string;
    platform?: string;
    sound?: string;
    soundUrl?: string;
};

export type TemplateContentSource = {
    title: string;
    url: string;
};

export type TemplateDirectoryContent = {
    title: string;
    seoTitle?: string;
    seoDescription?: string;
    intro: string;
    faq: AIVideoTemplateQA[];
};

export type TemplateContentFacts = {
    originalCreator?: string;
    firstPosted?: string;
    sound?: string;
    platform?: string;
};

/** 公开模板提示词：text 中的 @令牌 对应参考视频片段或上传照片槽位。 */
export type AIVideoTemplatePromptReference = {
    token: string;
    kind: "video" | "image" | string;
    clipId?: string;
    slot?: string;
};

export type AIVideoTemplatePrompt = {
    text: string;
    displayText?: string;
    references: AIVideoTemplatePromptReference[];
};

export type AIVideoTemplateContent = {
    title: string;
    headline?: string;
    seoTitle?: string;
    seoDescription?: string;
    summary?: string;
    facts?: TemplateContentFacts;
    originalPost?: TemplateOriginalPost;
    timeline?: TemplateTimelineNode[];
    sections?: TemplateContentSection[];
    faq?: AIVideoTemplateQA[];
    qa?: AIVideoTemplateQA[];
    sources?: TemplateContentSource[];
};

export type AIVideoTemplateModelOption = {
    id: string;
    name?: string;
    label?: string;
    labelKey?: string;
    provider?: string;
    resolutions: string[];
    durations?: number[];
};

export type AIVideoTemplateDetail = AIVideoTemplateCard & {
    id?: string;
    replacementDefault?: string;
    replacementChoices?: string[];
    models?: AIVideoTemplateModelOption[];
    clips: AIVideoTemplateClip[];
    slots: AIVideoTemplateSlot[];
    options: AIVideoTemplateOption[];
    content: Record<string, AIVideoTemplateContent>;
    contentLocale?: string;
    headline?: string;
    prompt?: AIVideoTemplatePrompt;
    attribution?: string;
    attributionUrl?: string;
    enabled?: boolean;
    sortOrder?: number;
    defaultModel?: string;
    isBuiltin?: boolean;
    createdAt?: string;
    updatedAt?: string;
};

export type TaskPriceConfirmation = {
    requestKey: string;
    amountMicrocredits: number;
    model?: string;
    resolution?: string;
    seconds?: number;
};

export type AIVideoTemplateQuote = {
    available?: boolean;
    reason?: string;
    model?: string;
    modelLabel?: string;
    clipId: string;
    resolution: string;
    durationSeconds: number;
    seconds?: number;
    durationMs?: number;
    creditsPerSecond: number;
    pricePerSecondCredits?: number;
    pricePerSecondMicrocredits?: number;
    totalCredits: number;
    amountCredits?: number;
    amountMicrocredits?: number;
    billingMode?: string;
    estimated?: boolean;
};

export type AIVideoTemplateGenerationInput = {
    replacement?: string;
    model?: string;
    clipId: string;
    images: string[];
    mode: "face_replace" | "scene_match" | "A" | "B";
    optionIds: string[];
    scene?: string;
    extra?: string;
    resolution: string;
    locale?: string;
    priceConfirmation?: TaskPriceConfirmation;
};

export type UploadSlotState = {
    file?: File;
    previewUrl?: string;
    resourceId?: string;
    status: "idle" | "uploading" | "ready" | "error";
    progress: number;
    error?: string;
};

export type AIVideoTemplatePageResponse = {
    total?: number;
    items: AIVideoTemplateCard[];
    nextCursor?: string;
    directory?: TemplateDirectoryContent;
};

export type AIVideoTemplateAdminListResponse = {
    items: AIVideoTemplateDetail[];
    total: number;
};

export type AIVideoTemplateAdminInput = {
    slug: string;
    title: string;
    headline?: string;
    categories: string[];
    heatStage?: HeatStage;
    plays?: number;
    likes?: number;
    newToday?: boolean;
    aspectRatio?: string;
    coverUrl: string;
    previewUrl: string;
    replacementDefault?: string;
    replacementChoices?: string[];
    clips?: AIVideoTemplateClip[];
    slots?: AIVideoTemplateSlot[];
    options?: AIVideoTemplateOption[];
    prompt?: AIVideoTemplatePrompt;
    content?: Record<string, AIVideoTemplateContent>;
    attribution?: string;
    attributionUrl?: string;
    defaultModel?: string;
    enabled?: boolean;
    sortOrder?: number;
    publishedAt?: string;
};
