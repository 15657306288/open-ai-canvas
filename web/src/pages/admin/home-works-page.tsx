import { App, Button, Form, Input, InputNumber, Tag, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CloudUpload, ExternalLink, Film, Image as ImageIcon, Pencil, Plus, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { Select } from "@/components/ui/base/select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
    adminCreateHomeWork,
    adminDeleteHomeWork,
    adminListHomeWorks,
    adminSearchHomeWorkCandidates,
    adminSetHomeWorkEnabled,
    adminUpdateHomeWork,
    HOME_WORK_CATEGORIES,
    type AdminHomeWork,
    type AdminHomeWorkCandidate,
    type AdminHomeWorkInput,
} from "@/services/api/home-works";
import { resourceFileUrl, uploadResourceFile } from "@/services/api/resources";
import { AdminPageFrame } from "./components/admin-shell";
import { AdminSearchInput } from "./components/admin-search-input";
import { AdminDataTable, AdminRowActions, AdminStatTile, AdminStatusBadge, AdminTableEmpty } from "./components/admin-ui";
import { AdminSwitch } from "./ui/controls";
import { AdminModal } from "./ui/overlays";

type HomeWorkFormValues = {
    canvasProjectId: string;
    title: string;
    description: string;
    category: string;
    coverUrl: string;
    videoUrl: string;
    authorName: string;
    authorAvatar: string;
    sortOrder: number;
    enabled: boolean;
};

type EditorDraft = {
    mode: "create" | "edit";
    existing?: AdminHomeWork;
    candidate?: AdminHomeWorkCandidate;
};

function formatDateTime(value: string): string {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function candidateAuthorLabel(candidate: AdminHomeWorkCandidate): string {
    return candidate.ownerDisplayName || candidate.ownerUsername || "创作者";
}

export default function AdminHomeWorksPage() {
    const { message } = App.useApp();
    const [keyword, setKeyword] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [enabledFilter, setEnabledFilter] = useState<"all" | "true" | "false">("all");
    const debouncedKeyword = useDebouncedValue(keyword.trim(), 250);

    const [pickerOpen, setPickerOpen] = useState(false);
    const [editorDraft, setEditorDraft] = useState<EditorDraft | null>(null);
    const [togglingId, setTogglingId] = useState("");

    const filtered = Boolean(debouncedKeyword || categoryFilter !== "all" || enabledFilter !== "all");

    const query = useQuery({
        queryKey: ["admin", "home-works"],
        queryFn: ({ signal }) => adminListHomeWorks(signal),
        placeholderData: keepPreviousData,
    });

    const allItems = query.data?.items || [];
    const categories = query.data?.categories?.length ? query.data.categories : [...HOME_WORK_CATEGORIES];
    const reload = () => void query.refetch();

    const items = useMemo(() => {
        const needle = debouncedKeyword.toLowerCase();
        return allItems.filter((item) => {
            if (categoryFilter !== "all" && item.category !== categoryFilter) {
                return false;
            }
            if (enabledFilter === "true" && !item.enabled) {
                return false;
            }
            if (enabledFilter === "false" && item.enabled) {
                return false;
            }
            if (needle) {
                const haystack = [item.title, item.description, item.category, item.authorName, item.canvasProjectId]
                    .join(" ")
                    .toLowerCase();
                if (!haystack.includes(needle)) {
                    return false;
                }
            }
            return true;
        });
    }, [allItems, debouncedKeyword, categoryFilter, enabledFilter]);

    const stats = useMemo(() => {
        const total = allItems.length;
        const enabledCount = allItems.filter((item) => item.enabled).length;
        const disabledCount = total - enabledCount;
        const totalClones = allItems.reduce((sum, item) => sum + (item.cloneCount || 0), 0);
        return { total, enabledCount, disabledCount, totalClones };
    }, [allItems]);

    const featuredCanvasIds = useMemo(() => new Set(allItems.map((item) => item.canvasProjectId).filter(Boolean)), [allItems]);

    const handleToggleEnabled = async (item: AdminHomeWork, enabled: boolean) => {
        setTogglingId(item.id);
        try {
            await adminSetHomeWorkEnabled(item.id, enabled);
            message.success(enabled ? "已在首页展示" : "已从首页下架");
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "状态更新失败");
        } finally {
            setTogglingId("");
        }
    };

    const handleDelete = async (item: AdminHomeWork) => {
        try {
            await adminDeleteHomeWork(item.id);
            message.success("精选作品已删除");
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "删除精选作品失败");
        }
    };

    const columns: ColumnsType<AdminHomeWork> = [
        {
            title: "封面",
            width: 112,
            render: (_, item) => (
                <div className="relative h-14 w-24 overflow-hidden rounded-md border border-border/60 bg-muted/40">
                    {item.coverUrl ? (
                        <img
                            src={item.coverUrl}
                            alt={item.title}
                            loading="lazy"
                            className="size-full object-cover"
                        />
                    ) : (
                        <div className="grid size-full place-items-center text-foreground/40">
                            <ImageIcon className="size-4" />
                        </div>
                    )}
                    {item.videoUrl ? (
                        <span className="absolute right-1 bottom-1 inline-flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[10px] text-white">
                            <Film className="size-2.5" />
                        </span>
                    ) : null}
                </div>
            ),
        },
        {
            title: "作品信息",
            render: (_, item) => (
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{item.title}</span>
                        <Tag bordered={false}>{item.category}</Tag>
                        {item.hasCanvas ? (
                            <Tag color="blue" bordered={false}>
                                可复制画布
                            </Tag>
                        ) : (
                            <Tag bordered={false}>未绑定画布</Tag>
                        )}
                    </div>
                    {item.description ? (
                        <p className="m-0 line-clamp-1 text-xs text-foreground/60">{item.description}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-foreground/50">
                        <span>作者：{item.authorName || "精选创作者"}</span>
                        {item.canvasProjectId ? <span className="font-mono">画布：{item.canvasProjectId}</span> : null}
                    </div>
                </div>
            ),
        },
        {
            title: "排序",
            dataIndex: "sortOrder",
            width: 78,
            align: "right",
            render: (value: number) => <span className="font-mono text-xs">{value}</span>,
        },
        {
            title: "打开次数",
            dataIndex: "cloneCount",
            width: 96,
            align: "right",
            render: (value: number) => <span className="font-mono text-xs">{value || 0}</span>,
        },
        {
            title: "首页展示",
            width: 112,
            render: (_, item) => (
                <div className="flex items-center gap-2">
                    <AdminSwitch
                        checked={item.enabled}
                        loading={togglingId === item.id}
                        onChange={(checked) => void handleToggleEnabled(item, checked)}
                    />
                    <AdminStatusBadge tone={item.enabled ? "success" : "neutral"} label={item.enabled ? "已展示" : "已停用"} />
                </div>
            ),
        },
        {
            title: "更新时间",
            width: 146,
            render: (_, item) => <span className="text-xs text-foreground/60">{formatDateTime(item.updatedAt)}</span>,
        },
        {
            title: "操作",
            width: 150,
            fixed: "right",
            render: (_, item) => (
                <AdminRowActions
                    actions={[
                        {
                            key: "preview",
                            label: "前台查看",
                            icon: <ExternalLink className="size-3.5" />,
                            onClick: () => {
                                window.open("/", "_blank", "noopener,noreferrer");
                            },
                        },
                        {
                            key: "edit",
                            label: "编辑",
                            icon: <Pencil className="size-3.5" />,
                            onClick: () => setEditorDraft({ mode: "edit", existing: item }),
                        },
                        {
                            key: "delete",
                            label: "删除",
                            icon: <Trash2 className="size-3.5" />,
                            danger: true,
                            confirm: {
                                title: `删除精选作品「${item.title}」？`,
                                description: "删除后将从首页 TV Show 移除，不会删除源画布或用户已复制的画布副本。",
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
            title="首页精选作品"
            description="挑选平台优秀画布项目上架到首页 TV Show，用户点击即可一键复制为自己的可编辑画布。"
            actions={
                <div className="flex flex-wrap gap-2">
                    <Button icon={<ExternalLink className="size-4" />} onClick={() => window.open("/", "_blank", "noopener,noreferrer")}>
                        预览首页
                    </Button>
                    <Button icon={<RefreshCw className="size-4" />} loading={query.isFetching} onClick={reload}>
                        刷新
                    </Button>
                    <Button icon={<Sparkles className="size-4" />} onClick={() => setPickerOpen(true)}>
                        从平台画布挑选
                    </Button>
                    <Button type="primary" icon={<Plus className="size-4" />} onClick={() => setEditorDraft({ mode: "create" })}>
                        手动新增
                    </Button>
                </div>
            }
        >
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <AdminStatTile label="全部精选作品" value={stats.total} />
                <AdminStatTile label="首页展示中" value={stats.enabledCount} />
                <AdminStatTile label="已停用" value={stats.disabledCount} />
                <AdminStatTile label="累计打开画布" value={stats.totalClones} />
            </section>

            <AdminDataTable<AdminHomeWork>
                toolbar={
                    <AdminSearchInput
                        allowClear
                        className="app-list-search"
                        prefix={<Search className="size-4 text-foreground/40" />}
                        value={keyword}
                        placeholder="搜索作品标题、作者或画布 ID"
                        aria-label="搜索首页精选作品"
                        onValueChange={setKeyword}
                    />
                }
                toolbarActive={filtered}
                toolbarFilters={
                    <>
                        <Select
                            ariaLabel="分类筛选"
                            className="w-40"
                            value={categoryFilter}
                            options={[{ value: "all", label: "全部分类" }, ...categories.map((cat) => ({ value: cat, label: cat }))]}
                            onChange={(value: string) => setCategoryFilter(value)}
                        />
                        <Select
                            ariaLabel="展示状态"
                            className="w-32"
                            value={enabledFilter}
                            options={[
                                { value: "all", label: "全部状态" },
                                { value: "true", label: "已展示" },
                                { value: "false", label: "已停用" },
                            ]}
                            onChange={(value: "all" | "true" | "false") => setEnabledFilter(value)}
                        />
                    </>
                }
                onReset={() => {
                    setKeyword("");
                    setCategoryFilter("all");
                    setEnabledFilter("all");
                }}
                empty={
                    <AdminTableEmpty
                        filtered={filtered}
                        title={filtered ? "未找到匹配的精选作品" : "还没有精选作品"}
                        description={
                            filtered
                                ? "尝试切换分类筛选或清空搜索关键词。"
                                : "点击右上角「从平台画布挑选」，把平台里的优秀画布项目一键精选到首页 TV Show。"
                        }
                        action={
                            filtered ? undefined : (
                                <Button type="primary" icon={<Sparkles className="size-4" />} onClick={() => setPickerOpen(true)}>
                                    从平台画布挑选
                                </Button>
                            )
                        }
                    />
                }
                table={{
                    rowKey: "id",
                    columns,
                    dataSource: items,
                    loading: query.isLoading,
                    pagination: { pageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100] },
                    size: "small",
                    scroll: { x: 960 },
                }}
            />

            <CandidatePickerModal
                open={pickerOpen}
                featuredCanvasIds={featuredCanvasIds}
                onClose={() => setPickerOpen(false)}
                onSelect={(candidate) => {
                    setPickerOpen(false);
                    setEditorDraft({ mode: "create", candidate });
                }}
            />

            <HomeWorkEditorModal
                draft={editorDraft}
                categories={categories}
                onClose={() => setEditorDraft(null)}
                onPickCandidate={() => setPickerOpen(true)}
                onSaved={() => {
                    setEditorDraft(null);
                    reload();
                }}
            />
        </AdminPageFrame>
    );
}

type CandidatePickerModalProps = {
    open: boolean;
    featuredCanvasIds: Set<string>;
    onClose: () => void;
    onSelect: (candidate: AdminHomeWorkCandidate) => void;
};

function CandidatePickerModal({ open, featuredCanvasIds, onClose, onSelect }: CandidatePickerModalProps) {
    const [searchText, setSearchText] = useState("");
    const debounced = useDebouncedValue(searchText.trim(), 250);

    const candidatesQuery = useQuery({
        queryKey: ["admin", "home-works", "candidates", debounced],
        queryFn: ({ signal }) => adminSearchHomeWorkCandidates({ q: debounced, limit: 40 }, signal),
        enabled: open,
        placeholderData: keepPreviousData,
    });

    const rows = candidatesQuery.data || [];

    return (
        <AdminModal
            title="从平台画布挑选作品"
            open={open}
            centered
            width="min(840px, calc(100vw - 32px))"
            footer={null}
            onCancel={onClose}
        >
            <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                        <AdminSearchInput
                            allowClear
                            prefix={<Search className="size-4 text-foreground/40" />}
                            value={searchText}
                            placeholder="按画布标题、画布 ID 或创作者用户名搜索..."
                            aria-label="搜索平台画布候选"
                            onValueChange={setSearchText}
                        />
                    </div>
                    <Button
                        icon={<RefreshCw className="size-4" />}
                        loading={candidatesQuery.isFetching}
                        onClick={() => void candidatesQuery.refetch()}
                    >
                        刷新
                    </Button>
                </div>

                {candidatesQuery.isLoading ? (
                    <div className="py-12 text-center text-sm text-foreground/50">正在加载平台画布列表…</div>
                ) : rows.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border py-12 text-center text-sm text-foreground/50">
                        未找到符合条件的平台画布项目
                    </div>
                ) : (
                    <div className="grid max-h-[58vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                        {rows.map((candidate) => {
                            const alreadyFeatured = featuredCanvasIds.has(candidate.canvasProjectId);
                            return (
                                <div
                                    key={candidate.canvasProjectId}
                                    className="flex gap-3 rounded-lg border border-border/70 bg-card/50 p-3 transition hover:border-foreground/30"
                                >
                                    <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-md bg-muted/50">
                                        {candidate.coverPreviewUrl ? (
                                            <img
                                                src={candidate.coverPreviewUrl}
                                                alt={candidate.title}
                                                loading="lazy"
                                                className="size-full object-cover"
                                            />
                                        ) : (
                                            <div className="grid size-full place-items-center text-xs text-foreground/40">
                                                <ImageIcon className="size-5" />
                                            </div>
                                        )}
                                        {candidate.videoPreviewUrl ? (
                                            <span className="absolute right-1 bottom-1 inline-flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[10px] text-white">
                                                <Film className="size-2.5" />
                                                视频
                                            </span>
                                        ) : null}
                                    </div>

                                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className="truncate font-medium text-foreground">
                                                    {candidate.title || "未命名画布"}
                                                </span>
                                                {alreadyFeatured ? (
                                                    <Tag color="green" bordered={false} className="m-0 shrink-0 text-[11px]">
                                                        已精选
                                                    </Tag>
                                                ) : null}
                                            </div>
                                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-foreground/55">
                                                <span>{candidateAuthorLabel(candidate)}</span>
                                                <span>·</span>
                                                <span>{candidate.nodeCount} 个节点</span>
                                            </div>
                                            <div className="mt-0.5 truncate font-mono text-[11px] text-foreground/40">
                                                {candidate.canvasProjectId}
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] text-foreground/45">{formatDateTime(candidate.updatedAt)}</span>
                                            <Button
                                                size="small"
                                                type="primary"
                                                onClick={() => onSelect(candidate)}
                                            >
                                                精选到首页
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </AdminModal>
    );
}

type HomeWorkEditorModalProps = {
    draft: EditorDraft | null;
    categories: string[];
    onClose: () => void;
    onPickCandidate: () => void;
    onSaved: () => void;
};

function HomeWorkEditorModal({ draft, categories, onClose, onPickCandidate, onSaved }: HomeWorkEditorModalProps) {
    const { message } = App.useApp();
    const [form] = Form.useForm<HomeWorkFormValues>();
    const [saving, setSaving] = useState(false);
    const [uploadingCover, setUploadingCover] = useState(false);
    const [uploadingVideo, setUploadingVideo] = useState(false);

    const coverPreview = Form.useWatch("coverUrl", form) || "";
    const videoPreview = Form.useWatch("videoUrl", form) || "";
    const open = Boolean(draft);
    const editing = draft?.existing;
    const busy = saving || uploadingCover || uploadingVideo;

    const handleUpload = async (file: File, kind: "image" | "video") => {
        if (kind === "image") setUploadingCover(true);
        else setUploadingVideo(true);
        try {
            const resource = await uploadResourceFile(file, kind, { fileName: file.name });
            const resolvedUrl = resource.publicUrl || resourceFileUrl(resource.id);
            form.setFieldValue(kind === "image" ? "coverUrl" : "videoUrl", resolvedUrl);
            message.success(kind === "image" ? "封面图已上传" : "预览视频已上传");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "文件上传失败");
        } finally {
            if (kind === "image") setUploadingCover(false);
            else setUploadingVideo(false);
        }
        return Upload.LIST_IGNORE;
    };

    const handleSave = async () => {
        const values = await form.validateFields();
        setSaving(true);
        try {
            const payload: AdminHomeWorkInput = {
                canvasProjectId: values.canvasProjectId.trim(),
                title: values.title.trim(),
                description: values.description.trim(),
                category: values.category,
                coverUrl: values.coverUrl.trim(),
                videoUrl: values.videoUrl.trim(),
                authorName: values.authorName.trim(),
                authorAvatar: values.authorAvatar.trim(),
                sortOrder: typeof values.sortOrder === "number" ? values.sortOrder : 100,
                enabled: values.enabled,
            };
            if (editing) {
                await adminUpdateHomeWork(editing.id, payload);
                message.success("精选作品已更新");
            } else {
                await adminCreateHomeWork(payload);
                message.success("已精选到首页 TV Show");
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
            title={editing ? `编辑精选作品 · ${editing.title}` : "新增首页精选作品"}
            open={open}
            centered
            width="min(720px, calc(100vw - 32px))"
            okText={editing ? "保存修改" : "发布到首页"}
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
                if (!visible || !draft) return;
                if (draft.existing) {
                    form.setFieldsValue({
                        canvasProjectId: draft.existing.canvasProjectId || "",
                        title: draft.existing.title || "",
                        description: draft.existing.description || "",
                        category: draft.existing.category || categories[0] || "精选画布",
                        coverUrl: draft.existing.coverUrl || "",
                        videoUrl: draft.existing.videoUrl || "",
                        authorName: draft.existing.authorName || "",
                        authorAvatar: draft.existing.authorAvatar || "",
                        sortOrder: draft.existing.sortOrder ?? 100,
                        enabled: draft.existing.enabled,
                    });
                    return;
                }
                const cand = draft.candidate;
                form.setFieldsValue({
                    canvasProjectId: cand?.canvasProjectId || "",
                    title: cand?.title || "",
                    description: "",
                    category: categories[0] || "精选画布",
                    coverUrl: cand?.coverPreviewUrl || "",
                    videoUrl: cand?.videoPreviewUrl || "",
                    authorName: cand ? candidateAuthorLabel(cand) : "",
                    authorAvatar: "",
                    sortOrder: 100,
                    enabled: true,
                });
            }}
        >
            <Form form={form} layout="vertical" requiredMark={false}>
                <Form.Item
                    label="关联平台画布项目 ID"
                    extra="绑定后，用户在首页点击「打开可编辑画布」将自动复制为独立副本并进入画布编辑器。"
                >
                    <div className="flex gap-2">
                        <Form.Item name="canvasProjectId" noStyle>
                            <Input placeholder="留空或点击右侧从平台画布挑选" />
                        </Form.Item>
                        <Button icon={<Sparkles className="size-4" />} onClick={onPickCandidate}>
                            挑选画布
                        </Button>
                    </div>
                </Form.Item>

                <div className="grid gap-3 sm:grid-cols-2">
                    <Form.Item name="title" label="作品标题" rules={[{ required: true, whitespace: true, message: "请输入作品标题" }]}>
                        <Input maxLength={120} placeholder="例如：高定黑金香水广告分镜" />
                    </Form.Item>
                    <Form.Item name="category" label="所属分类" rules={[{ required: true, message: "请选择作品分类" }]}>
                        <Select options={categories.map((cat) => ({ value: cat, label: cat }))} />
                    </Form.Item>
                </div>

                <Form.Item name="description" label="一句话简介">
                    <Input.TextArea rows={2} maxLength={240} placeholder="展示在标题下方的一行说明，例如：多镜头光影与分镜工作流" />
                </Form.Item>

                <div className="grid gap-3 sm:grid-cols-2">
                    <Form.Item name="authorName" label="作者署名">
                        <Input maxLength={80} placeholder="留空默认使用源画布作者名称" />
                    </Form.Item>
                    <Form.Item name="authorAvatar" label="作者头像地址（可选）">
                        <Input maxLength={500} placeholder="站内路径或 https:// 头像链接" />
                    </Form.Item>
                </div>

                <Form.Item
                    label="16:9 封面图地址"
                    extra="若已绑定含图片节点的画布，留空将自动提取画布首张图片；也可手动上传或填写 URL。"
                >
                    <div className="flex gap-2">
                        <Form.Item name="coverUrl" noStyle>
                            <Input placeholder="/api/public/home-works/... 或 https://..." />
                        </Form.Item>
                        <Upload
                            accept="image/*"
                            showUploadList={false}
                            beforeUpload={(file) => handleUpload(file, "image")}
                        >
                            <Button icon={<CloudUpload className="size-4" />} loading={uploadingCover}>
                                上传封面
                            </Button>
                        </Upload>
                    </div>
                </Form.Item>

                {coverPreview ? (
                    <div className="mb-4 overflow-hidden rounded-lg border border-border/70 bg-black/80">
                        <div className="aspect-video w-full max-w-sm">
                            <img src={coverPreview} alt="封面预览" className="size-full object-cover" />
                        </div>
                    </div>
                ) : null}

                <Form.Item
                    label="悬停预览视频地址（可选）"
                    extra="填写后卡片右下角会显示「悬停播放」角标，鼠标悬停自动静音循环播放。"
                >
                    <div className="flex gap-2">
                        <Form.Item name="videoUrl" noStyle>
                            <Input placeholder="MP4 / WebM 视频地址，留空则仅展示静态封面" />
                        </Form.Item>
                        <Upload
                            accept="video/*"
                            showUploadList={false}
                            beforeUpload={(file) => handleUpload(file, "video")}
                        >
                            <Button icon={<CloudUpload className="size-4" />} loading={uploadingVideo}>
                                上传视频
                            </Button>
                        </Upload>
                    </div>
                </Form.Item>

                {videoPreview ? (
                    <div className="mb-4 overflow-hidden rounded-lg border border-border/70 bg-black/80">
                        <div className="aspect-video w-full max-w-sm">
                            <video src={videoPreview} muted loop controls playsInline className="size-full object-cover" />
                        </div>
                    </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                    <Form.Item name="sortOrder" label="排序权重（越小越靠前）">
                        <InputNumber min={0} max={999999} className="w-full" />
                    </Form.Item>
                    <Form.Item name="enabled" label="立即在首页展示" valuePropName="checked">
                        <AdminSwitch />
                    </Form.Item>
                </div>
            </Form>
        </AdminModal>
    );
}
