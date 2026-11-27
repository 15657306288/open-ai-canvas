import { App, Button, Form, Input, InputNumber, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CloudUpload, ExternalLink, Film, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { Select } from "@/components/ui/base/select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ADMIN_CATEGORY_OPTIONS, categoryLabel } from "@/pages/ai-video-templates/components/categories";
import { formatCount } from "@/pages/ai-video-templates/utils";
import {
    adminCreateAIVideoTemplate,
    adminDeleteAIVideoTemplate,
    adminListAIVideoTemplates,
    adminSetAIVideoTemplateEnabled,
    adminUpdateAIVideoTemplate,
} from "@/services/api/ai-video-templates";
import { resourceFileUrl, uploadResourceFile } from "@/services/api/resources";
import type { AIVideoTemplateAdminInput, AIVideoTemplateClip, AIVideoTemplateContent, AIVideoTemplateDetail, AIVideoTemplatePrompt } from "@/types/ai-video-template";
import { AdminPageFrame } from "./components/admin-shell";
import { AdminSearchInput } from "./components/admin-search-input";
import { AdminDataTable, AdminRowActions, AdminStatTile, AdminStatusBadge, AdminTableEmpty } from "./components/admin-ui";
import { AdminSwitch } from "./ui/controls";
import { AdminModal } from "./ui/overlays";

const ASPECT_RATIO_OPTIONS = [
    { value: "9:16", label: "9:16 竖屏" },
    { value: "16:9", label: "16:9 横屏" },
    { value: "1:1", label: "1:1 方图" },
    { value: "3:4", label: "3:4 竖图" },
    { value: "4:3", label: "4:3 横图" },
];

type TemplateFormValues = {
    slug: string;
    title: string;
    headline: string;
    categories: string[];
    aspectRatio: string;
    coverUrl: string;
    previewUrl: string;
    videoUrl: string;
    promptText: string;
    summary: string;
    attribution: string;
    attributionUrl: string;
    sortOrder: number;
    enabled: boolean;
};

function templateSummary(item: AIVideoTemplateDetail): string {
    const content = item.content?.["zh-CN"] || item.content?.["zh"] || item.content?.["en-US"] || Object.values(item.content || {})[0];
    return content?.summary || "";
}

function templateVideoUrl(item: AIVideoTemplateDetail): string {
    return item.clips?.[0]?.fullUrl || item.previewUrl || "";
}

function defaultDimensionsForRatio(ratio: string): { width: number; height: number } {
    switch (ratio) {
        case "16:9":
            return { width: 1280, height: 720 };
        case "1:1":
            return { width: 1080, height: 1080 };
        case "4:3":
            return { width: 1024, height: 768 };
        case "3:4":
            return { width: 768, height: 1024 };
        default:
            return { width: 720, height: 1280 };
    }
}

export default function AdminAIVideoTemplatesPage() {
    const { message } = App.useApp();
    const [keyword, setKeyword] = useState("");
    const [category, setCategory] = useState("all");
    const [enabledFilter, setEnabledFilter] = useState<"all" | "true" | "false">("all");
    const debouncedKeyword = useDebouncedValue(keyword.trim(), 250);
    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<AIVideoTemplateDetail | null>(null);
    const [togglingSlug, setTogglingSlug] = useState("");

    const filtered = Boolean(debouncedKeyword || category !== "all" || enabledFilter !== "all");

    const query = useQuery({
        queryKey: ["admin", "ai-video-templates"],
        queryFn: ({ signal }) => adminListAIVideoTemplates({}, signal),
        placeholderData: keepPreviousData,
    });

    const allItems = query.data?.items || [];
    const reload = () => void query.refetch();

    const items = useMemo(() => {
        const needle = debouncedKeyword.toLowerCase();
        return allItems.filter((item) => {
            if (category !== "all" && !(item.categories || []).some((cat) => cat.toLowerCase() === category.toLowerCase())) {
                return false;
            }
            if (enabledFilter === "true" && item.enabled === false) {
                return false;
            }
            if (enabledFilter === "false" && item.enabled !== false) {
                return false;
            }
            if (needle) {
                const haystack = [item.slug, item.title, item.headline || "", templateSummary(item), ...(item.categories || [])]
                    .join(" ")
                    .toLowerCase();
                if (!haystack.includes(needle)) {
                    return false;
                }
            }
            return true;
        });
    }, [allItems, debouncedKeyword, category, enabledFilter]);

    const stats = useMemo(() => {
        const total = allItems.length;
        const enabledCount = allItems.filter((item) => item.enabled !== false).length;
        const disabledCount = total - enabledCount;
        const totalPlays = allItems.reduce((sum, item) => sum + (item.plays || 0), 0);
        return { total, enabledCount, disabledCount, totalPlays };
    }, [allItems]);

    const handleToggleEnabled = async (item: AIVideoTemplateDetail, enabled: boolean) => {
        setTogglingSlug(item.slug);
        try {
            await adminSetAIVideoTemplateEnabled(item.slug, enabled);
            message.success(enabled ? "模板已启用" : "模板已停用");
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "状态更新失败");
        } finally {
            setTogglingSlug("");
        }
    };

    const handleDelete = async (item: AIVideoTemplateDetail) => {
        try {
            await adminDeleteAIVideoTemplate(item.slug);
            message.success("模板已删除");
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "删除模板失败");
        }
    };

    const columns: ColumnsType<AIVideoTemplateDetail> = [
        {
            title: "封面",
            width: 72,
            render: (_, item) =>
                item.coverUrl ? (
                    <img
                        src={item.coverUrl}
                        alt={item.title}
                        loading="lazy"
                        className="h-14 w-10 rounded-[var(--radius-sm)] bg-[var(--library-cover-surface)] object-cover"
                    />
                ) : (
                    <span className="grid h-14 w-10 place-items-center rounded-[var(--radius-sm)] bg-[var(--library-cover-surface)] text-[var(--text-tertiary)]">
                        <Film className="size-4" />
                    </span>
                ),
        },
        {
            title: "模板信息",
            render: (_, item) => (
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{item.title}</span>
                        {item.isBuiltin ? <AdminStatusBadge label="内置" tone="info" /> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <span className="font-mono text-[var(--text-tertiary)]">{item.slug}</span>
                        <span>·</span>
                        <span>{item.aspectRatio || "9:16"}</span>
                        {item.headline && item.headline !== item.title ? (
                            <>
                                <span>·</span>
                                <span className="truncate">{item.headline}</span>
                            </>
                        ) : null}
                    </div>
                </div>
            ),
        },
        {
            title: "分类",
            width: 180,
            render: (_, item) => (
                <div className="flex flex-wrap gap-1">
                    {(item.categories || []).length ? (
                        item.categories.map((cat) => <AdminStatusBadge key={cat} label={categoryLabel(cat)} />)
                    ) : (
                        <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                </div>
            ),
        },
        {
            title: "播放",
            width: 96,
            align: "right",
            render: (_, item) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{formatCount(item.plays)}</span>,
        },
        {
            title: "排序",
            dataIndex: "sortOrder",
            width: 76,
            align: "center",
            render: (value?: number) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{value ?? 0}</span>,
        },
        {
            title: "启用",
            width: 84,
            align: "center",
            render: (_, item) => (
                <AdminSwitch
                    size="sm"
                    checked={item.enabled !== false}
                    loading={togglingSlug === item.slug}
                    aria-label={`启用模板 ${item.title}`}
                    onChange={(checked) => void handleToggleEnabled(item, checked)}
                />
            ),
        },
        {
            title: "操作",
            width: 200,
            align: "center",
            render: (_, item) => (
                <AdminRowActions
                    primary={{ label: "编辑", icon: <Pencil className="size-3.5" />, onClick: () => setEditing(item) }}
                    actions={[
                        {
                            key: "preview",
                            label: "查看",
                            icon: <ExternalLink className="size-3.5" />,
                            onClick: () => {
                                window.open(`/ai-video-templates/${encodeURIComponent(item.slug)}`, "_blank", "noopener,noreferrer");
                            },
                        },
                        {
                            key: "delete",
                            label: "删除",
                            icon: <Trash2 className="size-3.5" />,
                            danger: true,
                            confirm: {
                                title: `删除模板「${item.title}」？`,
                                description: "删除后前台模板广场将不再展示该模板；已生成的用户视频资产不受影响。",
                                okText: "确认删除",
                            },
                            onClick: () => handleDelete(item),
                        },
                    ]}
                />
            ),
        },
    ];

    return (
        <AdminPageFrame
            title="AI 视频模板"
            description="管理前台 AI 视频模板广场展示的参考视频、封面、提示词、分类与上下架状态。"
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button icon={<RefreshCw className="size-4" />} loading={query.isFetching} onClick={reload}>
                        刷新
                    </Button>
                    <Button type="primary" icon={<Plus className="size-4" />} onClick={() => setCreateOpen(true)}>
                        新建模板
                    </Button>
                </div>
            }
        >
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <AdminStatTile label="全部模板" value={stats.total} />
                <AdminStatTile label="已启用" value={stats.enabledCount} />
                <AdminStatTile label="已停用" value={stats.disabledCount} />
                <AdminStatTile label="累计播放" value={formatCount(stats.totalPlays)} />
            </section>

            <AdminDataTable<AIVideoTemplateDetail>
                toolbar={
                    <AdminSearchInput
                        allowClear
                        className="app-list-search"
                        prefix={<Search className="size-4 text-foreground/40" />}
                        value={keyword}
                        placeholder="搜索模板标题或 slug"
                        aria-label="搜索视频模板"
                        onValueChange={setKeyword}
                    />
                }
                toolbarActive={filtered}
                toolbarFilters={
                    <>
                        <Select
                            ariaLabel="分类筛选"
                            className="w-40"
                            value={category}
                            options={[{ value: "all", label: "全部分类" }, ...ADMIN_CATEGORY_OPTIONS.map((item) => ({ value: item.id, label: item.label }))]}
                            onChange={(value: string) => setCategory(value)}
                        />
                        <Select
                            ariaLabel="启用状态"
                            className="w-32"
                            value={enabledFilter}
                            options={[
                                { value: "all", label: "全部状态" },
                                { value: "true", label: "已启用" },
                                { value: "false", label: "已停用" },
                            ]}
                            onChange={(value: "all" | "true" | "false") => setEnabledFilter(value)}
                        />
                    </>
                }
                onReset={() => {
                    setKeyword("");
                    setCategory("all");
                    setEnabledFilter("all");
                }}
                empty={
                    <AdminTableEmpty
                        filtered={filtered}
                        title={filtered ? "没有匹配的视频模板" : "暂无 AI 视频模板"}
                        description={filtered ? "调整搜索词或筛选条件后重试。" : "点击右上角「新建模板」添加第一个视频模板。"}
                    />
                }
                table={{
                    rowKey: "slug",
                    dataSource: items,
                    columns,
                    loading: query.isLoading,
                    pagination: { pageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100] },
                    size: "small",
                    scroll: { x: 920 },
                }}
            />

            <TemplateEditorModal
                open={createOpen}
                onClose={() => setCreateOpen(false)}
                onSaved={() => {
                    setCreateOpen(false);
                    reload();
                }}
            />
            <TemplateEditorModal
                open={Boolean(editing)}
                template={editing || undefined}
                onClose={() => setEditing(null)}
                onSaved={() => {
                    setEditing(null);
                    reload();
                }}
            />
        </AdminPageFrame>
    );
}

function TemplateEditorModal({
    open,
    template,
    onClose,
    onSaved,
}: {
    open: boolean;
    template?: AIVideoTemplateDetail;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { message } = App.useApp();
    const [form] = Form.useForm<TemplateFormValues>();
    const [saving, setSaving] = useState(false);
    const [uploadingCover, setUploadingCover] = useState(false);
    const [uploadingVideo, setUploadingVideo] = useState(false);

    const coverUrl = Form.useWatch("coverUrl", form);
    const previewUrl = Form.useWatch("previewUrl", form);
    const busy = saving || uploadingCover || uploadingVideo;

    const handleUploadMedia = async (file: File, kind: "image" | "video") => {
        if (!file.type.startsWith(`${kind}/`)) {
            message.error(kind === "image" ? "请选择图片文件（JPG / PNG / WEBP）" : "请选择视频文件（MP4 / WEBM）");
            return false;
        }
        if (kind === "image") setUploadingCover(true);
        else setUploadingVideo(true);
        try {
            const resource = await uploadResourceFile(file, kind, { fileName: file.name });
            const resolvedUrl = resource.publicUrl || resourceFileUrl(resource.id);
            if (kind === "image") {
                form.setFieldValue("coverUrl", resolvedUrl);
            } else {
                form.setFieldsValue({ previewUrl: resolvedUrl, videoUrl: resolvedUrl });
            }
            message.success(kind === "image" ? "封面图上传成功" : "视频上传成功");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "上传失败");
        } finally {
            if (kind === "image") setUploadingCover(false);
            else setUploadingVideo(false);
        }
        return false;
    };

    const handleSave = async () => {
        if (busy) return;
        let values: TemplateFormValues;
        try {
            values = await form.validateFields();
        } catch {
            return;
        }

        const slug = values.slug.trim();
        const title = values.title.trim();
        const headline = values.headline?.trim() || title;
        const aspectRatio = values.aspectRatio || "9:16";
        const coverUrlTrimmed = values.coverUrl.trim();
        const previewUrlTrimmed = values.previewUrl.trim();
        const fullVideoUrl = values.videoUrl?.trim() || previewUrlTrimmed;
        const promptTextTrimmed = values.promptText?.trim() || "";
        const summaryTrimmed = values.summary?.trim() || "";

        const dims = defaultDimensionsForRatio(aspectRatio);
        const existingClips = template?.clips || [];
        const primaryClip: AIVideoTemplateClip = existingClips.length > 0
            ? {
                  ...existingClips[0],
                  title,
                  coverUrl: coverUrlTrimmed,
                  previewUrl: previewUrlTrimmed,
                  fullUrl: fullVideoUrl,
              }
            : {
                  id: slug,
                  title,
                  plays: 0,
                  likes: 0,
                  durationMs: 5000,
                  width: dims.width,
                  height: dims.height,
                  coverUrl: coverUrlTrimmed,
                  previewUrl: previewUrlTrimmed,
                  fullUrl: fullVideoUrl,
              };
        const clips: AIVideoTemplateClip[] = existingClips.length > 1 ? [primaryClip, ...existingClips.slice(1)] : [primaryClip];

        const existingPrompt = template?.prompt;
        let prompt: AIVideoTemplatePrompt | undefined;
        if (promptTextTrimmed) {
            const promptChanged = !existingPrompt || existingPrompt.text.trim() !== promptTextTrimmed;
            prompt = {
                text: promptTextTrimmed,
                displayText: promptChanged ? promptTextTrimmed : existingPrompt?.displayText || promptTextTrimmed,
                references: existingPrompt?.references?.length
                    ? existingPrompt.references
                    : [
                          { token: "@Video", kind: "video", clipId: primaryClip.id },
                          { token: "@Image1", kind: "image", slot: "image1" },
                      ],
            };
        }

        const existingContent: Record<string, AIVideoTemplateContent> = { ...(template?.content || {}) };
        const prevZh = existingContent["zh-CN"];
        existingContent["zh-CN"] = {
            ...(prevZh || {}),
            title,
            headline,
            seoTitle: prevZh?.seoTitle || `${title} · AI 视频模板`,
            seoDescription: summaryTrimmed || prevZh?.seoDescription || headline,
            summary: summaryTrimmed,
        };

        const payload: AIVideoTemplateAdminInput = {
            slug,
            title,
            headline,
            categories: values.categories?.length ? values.categories : ["ecommerce"],
            heatStage: template?.heatStage || "rising",
            plays: template?.plays,
            likes: template?.likes,
            newToday: template?.newToday,
            aspectRatio,
            coverUrl: coverUrlTrimmed,
            previewUrl: previewUrlTrimmed,
            replacementDefault: template?.replacementDefault,
            replacementChoices: template?.replacementChoices,
            clips,
            slots: template?.slots,
            options: template?.options,
            prompt,
            content: existingContent,
            attribution: values.attribution?.trim() || "",
            attributionUrl: values.attributionUrl?.trim() || "",
            defaultModel: template?.defaultModel,
            sortOrder: Number.isFinite(values.sortOrder) ? values.sortOrder : 0,
            enabled: values.enabled !== false,
            publishedAt: template?.publishedAt,
        };

        setSaving(true);
        try {
            if (template) {
                await adminUpdateAIVideoTemplate(template.slug, payload);
                message.success("模板已更新");
            } else {
                await adminCreateAIVideoTemplate(payload);
                message.success("模板已创建");
            }
            onSaved();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "保存失败");
        } finally {
            setSaving(false);
        }
    };

    return (
        <AdminModal
            title={template ? `编辑模板 · ${template.title}` : "新建 AI 视频模板"}
            open={open}
            centered
            width="min(720px, calc(100vw - 32px))"
            okText={template ? "保存修改" : "创建模板"}
            cancelText="取消"
            confirmLoading={saving}
            okButtonProps={{ disabled: uploadingCover || uploadingVideo }}
            cancelButtonProps={{ disabled: busy }}
            keyboard={!busy}
            mask={{ closable: !busy }}
            styles={{ body: { maxHeight: "calc(100dvh - 210px)", overflowY: "auto", paddingRight: 6 } }}
            onOk={() => void handleSave()}
            onCancel={() => {
                if (!busy) onClose();
            }}
            afterOpenChange={(visible) => {
                if (!visible) return;
                form.setFieldsValue({
                    slug: template?.slug || "",
                    title: template?.title || "",
                    headline: template?.headline || "",
                    categories: template?.categories?.length ? template.categories : ["ecommerce"],
                    aspectRatio: template?.aspectRatio || "9:16",
                    coverUrl: template?.coverUrl || "",
                    previewUrl: template?.previewUrl || "",
                    videoUrl: template ? templateVideoUrl(template) : "",
                    promptText: template?.prompt?.text || "",
                    summary: template ? templateSummary(template) : "",
                    attribution: template?.attribution || "",
                    attributionUrl: template?.attributionUrl || "",
                    sortOrder: template?.sortOrder ?? 0,
                    enabled: template ? template.enabled !== false : true,
                });
            }}
        >
            <Form form={form} layout="vertical" requiredMark={false}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Form.Item
                        name="slug"
                        label="唯一标识（Slug）"
                        rules={[
                            { required: true, whitespace: true, message: "请输入 slug" },
                            { pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: "仅支持小写字母、数字和短横线" },
                        ]}
                    >
                        <Input disabled={Boolean(template)} maxLength={80} placeholder="例如：perfume-reveal" />
                    </Form.Item>
                    <Form.Item name="title" label="模板短标题" rules={[{ required: true, whitespace: true, message: "请输入模板标题" }]}>
                        <Input maxLength={80} placeholder="例如：香水光影开箱揭幕" />
                    </Form.Item>
                </div>

                <Form.Item name="headline" label="详情页主标题（可选）">
                    <Input maxLength={160} placeholder="留空默认使用短标题" />
                </Form.Item>

                <div className="grid gap-3 sm:grid-cols-3">
                    <Form.Item name="categories" label="所属分类" className="sm:col-span-2" rules={[{ required: true, message: "请至少选择一个分类" }]}>
                        <Select
                            mode="multiple"
                            placeholder="选择分类"
                            options={ADMIN_CATEGORY_OPTIONS.map((item) => ({ value: item.id, label: item.label }))}
                        />
                    </Form.Item>
                    <Form.Item name="aspectRatio" label="画幅比例">
                        <Select options={ASPECT_RATIO_OPTIONS} />
                    </Form.Item>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <Form.Item name="coverUrl" label="封面图地址" rules={[{ required: true, whitespace: true, message: "请填写或上传封面图" }]}>
                            <Input placeholder="/ai-video-templates/refvid/xxx.jpg 或上传本地图片" />
                        </Form.Item>
                        <div className="mb-4 flex items-center gap-3">
                            {coverUrl ? (
                                <img src={coverUrl} alt="封面预览" className="h-16 w-12 rounded-[var(--radius-sm)] bg-[var(--library-cover-surface)] object-cover" />
                            ) : null}
                            <Upload accept="image/*" showUploadList={false} beforeUpload={(file) => handleUploadMedia(file, "image")}>
                                <Button size="small" loading={uploadingCover} icon={<CloudUpload className="size-3.5" />}>
                                    上传本地封面图
                                </Button>
                            </Upload>
                        </div>
                    </div>

                    <div>
                        <Form.Item name="previewUrl" label="预览视频地址" rules={[{ required: true, whitespace: true, message: "请填写或上传预览视频" }]}>
                            <Input placeholder="/ai-video-templates/refvid/xxx.mp4 或上传本地视频" />
                        </Form.Item>
                        <div className="mb-4 flex items-center gap-3">
                            {previewUrl ? (
                                <video src={previewUrl} muted playsInline preload="metadata" className="h-16 w-12 rounded-[var(--radius-sm)] bg-black object-cover" />
                            ) : null}
                            <Upload accept="video/*" showUploadList={false} beforeUpload={(file) => handleUploadMedia(file, "video")}>
                                <Button size="small" loading={uploadingVideo} icon={<CloudUpload className="size-3.5" />}>
                                    上传本地参考视频
                                </Button>
                            </Upload>
                        </div>
                    </div>
                </div>

                <Form.Item name="videoUrl" label="完整参考视频地址（选填，默认与预览视频一致）">
                    <Input placeholder="留空自动使用预览视频地址" />
                </Form.Item>

                <Form.Item name="promptText" label="默认生成提示词">
                    <Input.TextArea rows={3} placeholder="支持 @Video 与 @Image1 等槽位引用令牌…" />
                </Form.Item>

                <Form.Item name="summary" label="模板简介">
                    <Input.TextArea rows={2} placeholder="简要介绍该模板的镜头效果与适用商品/拍摄场景…" />
                </Form.Item>

                <div className="grid gap-3 sm:grid-cols-2">
                    <Form.Item name="attribution" label="署名与许可说明（选填）">
                        <Input maxLength={200} placeholder="例如：CC BY 4.0 · RefVid" />
                    </Form.Item>
                    <Form.Item name="attributionUrl" label="来源/许可链接（选填）">
                        <Input maxLength={300} placeholder="https://creativecommons.org/licenses/by/4.0/" />
                    </Form.Item>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                    <Form.Item name="sortOrder" label="排序权重（数值越小越靠前）">
                        <InputNumber className="!w-full" min={-9999} max={9999} />
                    </Form.Item>
                    <Form.Item name="enabled" label="前台启用状态" valuePropName="checked">
                        <AdminSwitch checkedChildren="启用" unCheckedChildren="停用" />
                    </Form.Item>
                </div>
            </Form>
        </AdminModal>
    );
}
