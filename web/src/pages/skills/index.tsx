import { App, Button, Dropdown, Input } from "antd";
import type { MenuProps } from "antd";
import {
    ArrowUp,
    BookOpen,
    Boxes,
    Check,
    ChevronLeft,
    ChevronRight,
    Clapperboard,
    FolderInput,
    FolderPlus,
    Globe2,
    Heart,
    Info,
    LayoutGrid,
    Library,
    LoaderCircle,
    Lock,
    Megaphone,
    MoreHorizontal,
    Palette,
    Play,
    Plus,
    Puzzle,
    RotateCcw,
    Search,
    ShoppingBag,
    Sparkles,
    Store,
    Trash2,
    UserRound,
    WandSparkles,
    X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { PaginationBar, WorkspacePage } from "@/components/layout/workspace-page";
import { WorkspaceErrorState } from "@/components/layout/workspace-state";
import { SkillCurationBrowser, curationQuery, effectiveCurationRoot, useSkillCuration } from "@/components/skills/skill-curation-browser";
import { SkillRecommendationsModal } from "@/components/skills/skill-recommendations-modal";
import { Select } from "@/components/ui/base/select";
import { Tooltip } from "@/components/ui/base/tooltip";
import { AppModal } from "@/components/ui/product/app-modal";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { buildSkillCanvasPrompt, saveSkillCanvasHandoff } from "@/lib/canvas/skill-handoff";
import { useSkillAdministrationAccess } from "@/lib/skill-access";
import { cn } from "@/lib/utils";
import { fallbackSkillCategories, formatSkillCount, skillCategoryLabel } from "@/pages/skills/skill-catalog";
import { SkillDetailModal } from "@/pages/skills/skill-detail-drawer";
import { SkillEditorDrawer } from "@/pages/skills/skill-editor-drawer";
import { SkillInstallModal } from "@/pages/skills/skill-install-modal";
import { SkillShowcaseCover } from "@/pages/skills/skill-showcase-cover";
import {
    buildPageSkillCovers,
    describeSkill,
    skillGuideSlug,
    skillIdForGuideSlug,
    skillPreviewVideoUrl,
    type SkillCoverSources,
} from "@/pages/skills/skill-purpose";
import {
    addSkill,
    createSkillLibraryCategory,
    deleteSkill,
    deleteSkillLibraryCategory,
    getSkill,
    likeSkill,
    listSkillLibraryCategories,
    listSkills,
    removeSkill,
    setSkillLibraryCategory,
    syncSkill,
    unlikeSkill,
    type Skill,
    type SkillCategory,
    type SkillLibraryCategory,
    type SkillLibraryCategoryList,
    type SkillScope,
    type SkillSort,
} from "@/services/api/skills";

import "./skills-libtv.css";

const scopeOptions: Array<{ label: string; value: SkillScope; icon: LucideIcon }> = [
    { label: "技能广场", value: "public", icon: Store },
    { label: "我的技能", value: "mine", icon: Library },
    { label: "我创建的", value: "created", icon: UserRound },
    { label: "我的收藏", value: "favorites", icon: Heart },
];

const categoryIcons: Record<string, LucideIcon> = {
    drama: Clapperboard,
    ecommerce: ShoppingBag,
    creative: Palette,
    social: Megaphone,
    others: Puzzle,
};

const cardArtLabels: Record<string, string> = {
    drama: "DRAMA",
    ecommerce: "BRAND",
    creative: "CREATE",
    social: "SOCIAL",
    others: "STUDIO",
};

const sortOptions: Array<{ label: string; value: SkillSort }> = [
    { label: "最多加入", value: "popular" },
    { label: "最新发布", value: "new" },
    { label: "最近更新", value: "updated" },
];

const categoryIconOf = (value: string) => categoryIcons[value] ?? Boxes;

export default function SkillsPage() {
    const { curation, error: curationError, retry: retryCuration } = useSkillCuration();
    const [platformCategory, setPlatformCategory] = useState("");
    const { message, modal } = App.useApp();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedOpen = searchParams.get("open");

    const heroRef = useRef<HTMLElement>(null);
    const ideaInputRef = useRef<HTMLTextAreaElement>(null);
    const categoryPillsRef = useRef<HTMLDivElement>(null);
    const discoveryRef = useRef<HTMLElement>(null);

    const [scope, setScope] = useState<SkillScope>("public");
    const [sort, setSort] = useState<SkillSort>("popular");
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebouncedValue(search, 250);
    const [idea, setIdea] = useState("");
    const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
    const [tag, setTag] = useState("all");

    useEffect(() => {
        if (curation?.enabled) setTag("all");
    }, [curation?.enabled]);

    const [libraryCategoryId, setLibraryCategoryId] = useState("all");
    const [libraryCategoryList, setLibraryCategoryList] = useState<SkillLibraryCategoryList | null>(null);
    const [libraryCategoryError, setLibraryCategoryError] = useState("");
    const [categoryEditorOpen, setCategoryEditorOpen] = useState(false);
    const [categoryName, setCategoryName] = useState("");
    const [categoryScope, setCategoryScope] = useState<"personal" | "platform">("personal");
    const [categorySaving, setCategorySaving] = useState(false);

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(24);
    const [skills, setSkills] = useState<Skill[]>([]);
    const [categories, setCategories] = useState<SkillCategory[]>(fallbackSkillCategories);
    const [total, setTotal] = useState(0);
    const [scopeCounts, setScopeCounts] = useState<Partial<Record<SkillScope, number>>>({});
    const [countsKey, setCountsKey] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const [activeSkill, setActiveSkill] = useState<Skill | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [mutatingID, setMutatingID] = useState("");
    const [editorOpen, setEditorOpen] = useState(false);
    const [installOpen, setInstallOpen] = useState(false);
    const [recommendationsOpen, setRecommendationsOpen] = useState(false);
    const [editingSkill, setEditingSkill] = useState<Skill | null>(null);

    const isAdmin = useSkillAdministrationAccess();
    const isLibraryScope = scope === "mine" || scope === "created";
    const libraryCategoryScope = scope === "created" ? "created" : "mine";

    const covers = useMemo(() => buildPageSkillCovers(skills), [skills]);
    const reload = useCallback(() => setReloadKey((value) => value + 1), []);
    const refreshCounts = useCallback(() => setCountsKey((value) => value + 1), []);

    // 支持 ?open=<slug> 或 ?open=<skillId> 自动打开技能详情弹窗
    useEffect(() => {
        if (!requestedOpen) return;
        const resolvedId = skillIdForGuideSlug(requestedOpen) || requestedOpen;
        let cancelled = false;
        setDetailLoading(true);
        getSkill(resolvedId)
            .then(({ skill }) => {
                if (!cancelled) setActiveSkill(skill);
            })
            .catch((error) => {
                if (!cancelled) message.error(error instanceof Error ? error.message : "技能详情加载失败");
            })
            .finally(() => {
                if (!cancelled) setDetailLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [requestedOpen, message]);

    const closeDetailModal = () => {
        setActiveSkill(null);
        if (searchParams.has("open")) {
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.delete("open");
                return next;
            }, { replace: true });
        }
    };

    const selectScope = (next: SkillScope) => {
        setScope(next);
        setTag("all");
        setPlatformCategory("");
        setLibraryCategoryId("all");
        setPage(1);
    };

    useEffect(() => {
        if (!platformCategory) return;
        const valid =
            platformCategory === "__uncategorized__" ||
            (platformCategory.startsWith("root:")
                ? curation?.roots?.some((root) => root.id === platformCategory.slice(5))
                : curation?.categories.some((item) => item.id === platformCategory));
        if (!curation?.enabled || !valid) {
            setPlatformCategory("");
            setPage(1);
        }
    }, [curation, platformCategory]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setLoadError("");
        const libraryFilter = isLibraryScope
            ? libraryCategoryId === "__uncategorized__"
                ? { libraryUncategorized: true }
                : libraryCategoryId !== "all"
                  ? { libraryCategoryId }
                  : {}
            : {};

        listSkills({
            page,
            pageSize,
            scope,
            sort,
            search: debouncedSearch || undefined,
            tag: !isLibraryScope && tag !== "all" ? tag : undefined,
            ...libraryFilter,
            ...(isLibraryScope ? {} : curationQuery(curation, platformCategory)),
        })
            .then((result) => {
                if (cancelled) return;
                setSkills(result.skills);
                setTotal(result.totalCount);
                if (result.categories.length) setCategories(result.categories);
            })
            .catch((error) => {
                if (cancelled) return;
                setSkills([]);
                setTotal(0);
                setLoadError(error instanceof Error ? error.message : "技能加载失败");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [debouncedSearch, isLibraryScope, libraryCategoryId, page, pageSize, reloadKey, scope, sort, tag, curation, platformCategory]);

    // 范围计数
    useEffect(() => {
        let cancelled = false;
        void Promise.allSettled(scopeOptions.map((option) => listSkills({ scope: option.value, page: 1, pageSize: 1 }))).then((results) => {
            if (cancelled) return;
            const next: Partial<Record<SkillScope, number>> = {};
            results.forEach((result, index) => {
                if (result.status === "fulfilled") next[scopeOptions[index].value] = result.value.totalCount;
            });
            setScopeCounts(next);
        });
        return () => {
            cancelled = true;
        };
    }, [reloadKey, countsKey]);

    // 个人/平台技能库分类
    useEffect(() => {
        let cancelled = false;
        setLibraryCategoryError("");
        listSkillLibraryCategories(libraryCategoryScope)
            .then((result) => {
                if (!cancelled) setLibraryCategoryList(result);
            })
            .catch((error) => {
                if (!cancelled) {
                    setLibraryCategoryList(null);
                    setLibraryCategoryError(error instanceof Error ? error.message : "技能库分类加载失败");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [libraryCategoryScope, reloadKey]);

    const curationRoots = curation?.enabled ? (curation.roots || []).filter((root) => root.enabled !== false) : [];
    const libraryCategories = libraryCategoryList?.categories ?? [];
    const categoryFiltered = isLibraryScope ? libraryCategoryId !== "all" : Boolean(platformCategory) || tag !== "all";
    const filtersActive = Boolean(search || categoryFiltered || sort !== "popular");

    const resetFilters = useCallback(() => {
        setSearch("");
        setTag("all");
        setPlatformCategory("");
        setLibraryCategoryId("all");
        setSort("popular");
        setPage(1);
    }, []);

    const patchSkill = useCallback((next: Skill) => {
        setSkills((items) => items.map((item) => (item.skillId === next.skillId ? { ...item, ...next, instruction: next.instruction || item.instruction } : item)));
        setActiveSkill((current) => (current?.skillId === next.skillId ? { ...current, ...next, instruction: next.instruction || current.instruction } : current));
        setSelectedSkill((current) => (current?.skillId === next.skillId ? { ...current, ...next } : current));
    }, []);

    const openSkill = async (skill: Skill) => {
        setActiveSkill(skill);
        setDetailLoading(true);
        try {
            const result = await getSkill(skill.skillId);
            setActiveSkill(result.skill);
            patchSkill(result.skill);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "技能详情加载失败");
            setActiveSkill(null);
        } finally {
            setDetailLoading(false);
        }
    };

    const openEditor = async (skill?: Skill) => {
        if (!isAdmin) return;
        if (!skill) {
            setEditingSkill(null);
            setEditorOpen(true);
            return;
        }
        try {
            const result = skill.instruction ? { skill } : await getSkill(skill.skillId);
            setActiveSkill(null);
            setEditingSkill(result.skill);
            setEditorOpen(true);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "技能读取失败");
        }
    };

    const openWorkbench = (skill: Skill) => {
        if (!isAdmin || !skill.isOwner) return;
        setActiveSkill(null);
        navigate(`/skills/${encodeURIComponent(skill.skillId)}/edit`);
    };

    const toggleAdded = async (skill: Skill) => {
        if (skill.isOwner) return;
        setMutatingID(skill.skillId);
        try {
            const result = skill.isAdded ? await removeSkill(skill.skillId) : await addSkill(skill.skillId);
            patchSkill(result.skill);
            if (!result.skill.isAdded) {
                setSelectedSkill((current) => (current?.skillId === result.skill.skillId ? null : current));
            }
            message.success(result.skill.isAdded ? "已加入我的技能" : "已从我的技能移除");
            if (scope === "mine") reload();
            else refreshCounts();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "技能状态更新失败");
        } finally {
            setMutatingID("");
        }
    };

    const chooseSkillToUse = async (skill: Skill) => {
        let next = skill;
        if (!skill.isOwner && !skill.isAdded) {
            setMutatingID(skill.skillId);
            try {
                next = (await addSkill(skill.skillId)).skill;
                patchSkill(next);
                refreshCounts();
            } catch (error) {
                message.error(error instanceof Error ? error.message : "加入技能失败");
                return;
            } finally {
                setMutatingID("");
            }
        }
        setSelectedSkill(next);
        requestAnimationFrame(() => {
            heroRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            window.setTimeout(() => ideaInputRef.current?.focus({ preventScroll: true }), 180);
        });
    };

    const submitIdea = () => {
        const intent = idea.trim();
        if (!intent) {
            message.info(selectedSkill ? `请先输入想让「${selectedSkill.skillName}」处理的创作需求` : "请输入创作需求或想搜索的技能关键词");
            ideaInputRef.current?.focus();
            return;
        }
        if (!selectedSkill) {
            setSearch(intent);
            setPage(1);
            discoveryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        const handoff = saveSkillCanvasHandoff({
            skillId: selectedSkill.skillId,
            skillName: selectedSkill.skillName,
            prompt: buildSkillCanvasPrompt(selectedSkill.skillName, intent),
        });
        if (!handoff) {
            message.error("暂无法启动画布会话，请检查浏览器存储权限");
            return;
        }
        navigate(`/canvas?mode=new&skill-handoff=${encodeURIComponent(handoff.id)}`);
    };

    const toggleLiked = async (skill: Skill) => {
        setMutatingID(skill.skillId);
        try {
            const result = skill.isLike ? await unlikeSkill(skill.skillId) : await likeSkill(skill.skillId);
            patchSkill(result.skill);
            message.success(result.skill.isLike ? "已收藏" : "已取消收藏");
            if (scope === "favorites" && !result.skill.isLike) reload();
            else refreshCounts();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "收藏状态更新失败");
        } finally {
            setMutatingID("");
        }
    };

    const synchronizeSkill = async (skill: Skill) => {
        if (!isAdmin) return;
        setMutatingID(skill.skillId);
        try {
            const result = await syncSkill(skill.skillId);
            patchSkill(result.skill);
            message.success(result.skill.versionId === skill.versionId ? "已是最新版本" : "已同步最新版本");
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "GitHub 技能同步失败");
        } finally {
            setMutatingID("");
        }
    };

    const confirmDelete = (skill: Skill) => {
        if (!isAdmin) return;
        modal.confirm({
            title: `删除「${skill.skillName}」？`,
            content: "删除后，其他用户将无法继续使用该技能，已有加入和收藏关系也会一并移除。",
            okText: "删除技能",
            okButtonProps: { danger: true },
            cancelText: "取消",
            onOk: async () => {
                try {
                    await deleteSkill(skill.skillId);
                    setActiveSkill(null);
                    setSelectedSkill((current) => (current?.skillId === skill.skillId ? null : current));
                    message.success("技能已删除");
                    reload();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : "技能删除失败");
                    throw error;
                }
            },
        });
    };

    const saveLibraryCategory = async () => {
        const name = categoryName.trim();
        if (!name) {
            message.error("请输入分类名称");
            return;
        }
        setCategorySaving(true);
        try {
            await createSkillLibraryCategory({ name, scope: isAdmin ? categoryScope : "personal" });
            message.success("技能库分类已创建");
            setCategoryEditorOpen(false);
            setCategoryName("");
            setLibraryCategoryId("all");
            setPage(1);
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "分类创建失败");
        } finally {
            setCategorySaving(false);
        }
    };

    const confirmDeleteLibraryCategory = (category: SkillLibraryCategory) => {
        modal.confirm({
            title: `删除分类「${category.name}」？`,
            content: "删除分类只会解除技能与该分类的关联，不会删除技能本身。",
            okText: "删除分类",
            okButtonProps: { danger: true },
            cancelText: "取消",
            onOk: async () => {
                try {
                    await deleteSkillLibraryCategory(category.id);
                    if (libraryCategoryId === category.id) setLibraryCategoryId("all");
                    message.success("分类已删除，技能仍保留在技能库中");
                    reload();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : "分类删除失败");
                    throw error;
                }
            },
        });
    };

    const assignLibraryCategory = async (skill: Skill, categoryId: string) => {
        setMutatingID(skill.skillId);
        try {
            const result = await setSkillLibraryCategory(skill.skillId, categoryId);
            patchSkill(result.skill);
            message.success(categoryId ? "技能已移入分类" : "已取消技能归类");
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "技能归类失败");
        } finally {
            setMutatingID("");
        }
    };

    const openCategoryEditor = () => {
        setCategoryName("");
        setCategoryScope("personal");
        setCategoryEditorOpen(true);
    };

    const selectedPurpose = selectedSkill ? describeSkill(selectedSkill) : null;

    return (
        <>
            <WorkspacePage className="libtv-skills-page" fluid>
                <div className="libtv-skills-shell">
                    {/* 1. 顶部 Hero 与灵感输入框 */}
                    <section ref={heroRef} className="libtv-skills-hero" aria-labelledby="skills-hero-title">
                        <h1 id="skills-hero-title">用专业技能，让 AI 按你的工作流创作</h1>
                        <p className="libtv-skills-hero-sub">选择任意技能或直接输入想法，一键带入画布工作台自动拆解与生成。</p>

                        <div className="libtv-idea-composer">
                            {selectedSkill ? (
                                <div className="libtv-selected-skill" role="status">
                                    <Sparkles aria-hidden="true" />
                                    <span>{selectedSkill.skillName}</span>
                                    <button type="button" aria-label="取消已选技能" onClick={() => setSelectedSkill(null)}>
                                        <X aria-hidden="true" />
                                    </button>
                                </div>
                            ) : null}

                            <textarea
                                ref={ideaInputRef}
                                value={idea}
                                className={selectedSkill ? "has-selected-skill" : undefined}
                                aria-label="输入创作需求或搜索技能"
                                placeholder={
                                    selectedSkill && selectedPurpose
                                        ? `使用「${selectedSkill.skillName}」创作：输入${selectedPurpose.input}（Ctrl + Enter 直达画布）…`
                                        : "描述你想做的短剧、电商视频、角色设定或分镜需求，按 Ctrl + Enter 匹配技能…"
                                }
                                onChange={(event) => setIdea(event.target.value)}
                                onKeyDown={(event) => {
                                    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                                        event.preventDefault();
                                        submitIdea();
                                    }
                                }}
                            />

                            <div className="libtv-composer-footer">
                                <div className="libtv-composer-tools">
                                    <button type="button" className="libtv-tool-pill" onClick={() => setRecommendationsOpen(true)}>
                                        <Sparkles aria-hidden="true" />
                                        <span>行业推荐技能包</span>
                                    </button>
                                    {isAdmin ? (
                                        <>
                                            <button type="button" className="libtv-tool-pill" onClick={() => setInstallOpen(true)}>
                                                <Plus aria-hidden="true" />
                                                <span>导入技能</span>
                                            </button>
                                            <button type="button" className="libtv-tool-pill" onClick={() => void openEditor()}>
                                                <WandSparkles aria-hidden="true" />
                                                <span>新建技能</span>
                                            </button>
                                        </>
                                    ) : null}
                                    <span className="libtv-composer-hint">{selectedSkill ? "Ctrl + Enter 立即在画布中启动" : "点卡片「使用」可绑定技能直达画布"}</span>
                                </div>
                                <button type="button" className="libtv-composer-submit" onClick={submitIdea}>
                                    <span>{selectedSkill ? "进入画布" : "匹配技能"}</span>
                                    <ArrowUp aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    </section>

                    {/* 2. 3 步「什么是技能」介绍条 */}
                    <section className="libtv-skill-intro" aria-label="什么是技能">
                        <div className="libtv-skill-intro-copy">
                            <span>什么是技能</span>
                            <p>
                                <strong>把导演工艺、提示词方法与行业模板封装成可复用能力。</strong>
                                无需反复编写长提示词，在画布里随时组合调用。
                            </p>
                        </div>
                        <ol className="libtv-skill-intro-steps">
                            <li>
                                <b>01</b>
                                <span>挑选场景技能，查看输入输出指南</span>
                            </li>
                            <li>
                                <b>02</b>
                                <span>输入故事、商品或画面参考需求</span>
                            </li>
                            <li>
                                <b>03</b>
                                <span>画布 Agent 自动按 SOP 产出结果</span>
                            </li>
                        </ol>
                        <img src="/skill-covers/yingce-short-drama-workflow-sm.webp" alt="" loading="lazy" />
                    </section>

                    {/* 3. 平台策展浏览器（仅后台开启策展时渲染） */}
                    {!isLibraryScope ? (
                        <div className="libtv-curation-wrap">
                            <SkillCurationBrowser
                                data={curation}
                                value={platformCategory}
                                onChange={(value) => {
                                    setPlatformCategory(value);
                                    setPage(1);
                                }}
                                error={curationError}
                                retry={retryCuration}
                            />
                        </div>
                    ) : null}

                    {/* 4. 发现栏：范围标签 + 分类胶囊 + 搜索排序 */}
                    <section ref={discoveryRef} className="libtv-discovery" aria-label="发现与管理技能">
                        <div className="libtv-discovery-head">
                            <div className="libtv-scope-tabs" role="tablist" aria-label="技能范围">
                                {scopeOptions.map((option) => {
                                    const Icon = option.icon;
                                    const count = scopeCounts[option.value];
                                    return (
                                        <button
                                            key={option.value}
                                            type="button"
                                            role="tab"
                                            aria-selected={scope === option.value}
                                            className={scope === option.value ? "is-active" : undefined}
                                            onClick={() => selectScope(option.value)}
                                        >
                                            <Icon aria-hidden="true" />
                                            <span>{option.label}</span>
                                            {count !== undefined ? <span className="libtv-scope-count">{formatSkillCount(count)}</span> : null}
                                        </button>
                                    );
                                })}
                            </div>
                            <span className="libtv-discovery-meta">{loading && !skills.length ? "加载中…" : `共 ${total} 个技能`}</span>
                        </div>

                        <div className="libtv-discovery-controls">
                            {/* 广场/收藏：品类胶囊轨；我的/创建：技能库自定义分类条 */}
                            {!isLibraryScope ? (
                                <div className="libtv-category-rail">
                                    <button
                                        type="button"
                                        className="libtv-rail-arrow"
                                        aria-label="向左滚动分类"
                                        onClick={() => categoryPillsRef.current?.scrollBy({ left: -240, behavior: "smooth" })}
                                    >
                                        <ChevronLeft aria-hidden="true" />
                                    </button>
                                    <div ref={categoryPillsRef} className="libtv-category-pills">
                                        <button
                                            type="button"
                                            className={cn("libtv-pill-btn", tag === "all" && "is-active")}
                                            aria-pressed={tag === "all"}
                                            onClick={() => {
                                                setTag("all");
                                                setPage(1);
                                            }}
                                        >
                                            <LayoutGrid aria-hidden="true" />
                                            <span>全部</span>
                                        </button>
                                        {categories.map((category) => {
                                            const Icon = categoryIconOf(category.value);
                                            return (
                                                <button
                                                    key={category.value}
                                                    type="button"
                                                    className={cn("libtv-pill-btn", tag === category.value && "is-active")}
                                                    aria-pressed={tag === category.value}
                                                    onClick={() => {
                                                        setTag(category.value);
                                                        setPage(1);
                                                    }}
                                                >
                                                    <Icon aria-hidden="true" />
                                                    <span>{category.label}</span>
                                                    {category.count !== undefined ? <span className="libtv-pill-count">{formatSkillCount(category.count)}</span> : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <button
                                        type="button"
                                        className="libtv-rail-arrow"
                                        aria-label="向右滚动分类"
                                        onClick={() => categoryPillsRef.current?.scrollBy({ left: 240, behavior: "smooth" })}
                                    >
                                        <ChevronRight aria-hidden="true" />
                                    </button>
                                </div>
                            ) : (
                                <div className="libtv-category-rail">
                                    <div ref={categoryPillsRef} className="libtv-category-pills">
                                        <button
                                            type="button"
                                            className={cn("libtv-pill-btn", libraryCategoryId === "all" && "is-active")}
                                            aria-pressed={libraryCategoryId === "all"}
                                            onClick={() => {
                                                setLibraryCategoryId("all");
                                                setPage(1);
                                            }}
                                        >
                                            <Library aria-hidden="true" />
                                            <span>全部</span>
                                            {libraryCategoryList?.totalCount !== undefined ? (
                                                <span className="libtv-pill-count">{formatSkillCount(libraryCategoryList.totalCount)}</span>
                                            ) : null}
                                        </button>
                                        <button
                                            type="button"
                                            className={cn("libtv-pill-btn", libraryCategoryId === "__uncategorized__" && "is-active")}
                                            aria-pressed={libraryCategoryId === "__uncategorized__"}
                                            onClick={() => {
                                                setLibraryCategoryId("__uncategorized__");
                                                setPage(1);
                                            }}
                                        >
                                            <FolderInput aria-hidden="true" />
                                            <span>未分类</span>
                                            {libraryCategoryList?.uncategorizedCount !== undefined ? (
                                                <span className="libtv-pill-count">{formatSkillCount(libraryCategoryList.uncategorizedCount)}</span>
                                            ) : null}
                                        </button>
                                        {libraryCategories.map((category) => (
                                            <span key={category.id} className="libtv-library-pill-group">
                                                <button
                                                    type="button"
                                                    className={cn("libtv-pill-btn", libraryCategoryId === category.id && "is-active")}
                                                    aria-pressed={libraryCategoryId === category.id}
                                                    onClick={() => {
                                                        setLibraryCategoryId(category.id);
                                                        setPage(1);
                                                    }}
                                                >
                                                    {category.scope === "platform" ? <Globe2 aria-hidden="true" /> : <FolderInput aria-hidden="true" />}
                                                    <span>{category.name}</span>
                                                    <span className="libtv-pill-count">{formatSkillCount(category.count)}</span>
                                                </button>
                                                {category.scope === "personal" || isAdmin ? (
                                                    <button
                                                        type="button"
                                                        className="libtv-library-pill-del"
                                                        aria-label={`删除分类 ${category.name}`}
                                                        title="删除分类"
                                                        onClick={() => confirmDeleteLibraryCategory(category)}
                                                    >
                                                        <Trash2 aria-hidden="true" />
                                                    </button>
                                                ) : null}
                                            </span>
                                        ))}
                                        <button type="button" className="libtv-pill-btn" onClick={openCategoryEditor}>
                                            <FolderPlus aria-hidden="true" />
                                            <span>新建分类</span>
                                        </button>
                                    </div>
                                    {libraryCategoryError ? (
                                        <Button type="link" size="small" onClick={reload}>
                                            重试分类
                                        </Button>
                                    ) : null}
                                </div>
                            )}

                            <div className="libtv-search-sort">
                                <label className="libtv-skill-search">
                                    <Search aria-hidden="true" />
                                    <input
                                        value={search}
                                        placeholder="搜索技能名称或简介…"
                                        aria-label="搜索技能名称或简介"
                                        onChange={(event) => {
                                            setSearch(event.target.value);
                                            setPage(1);
                                        }}
                                    />
                                    {search ? (
                                        <button
                                            type="button"
                                            aria-label="清除搜索"
                                            onClick={() => {
                                                setSearch("");
                                                setPage(1);
                                            }}
                                        >
                                            <X aria-hidden="true" />
                                        </button>
                                    ) : null}
                                </label>
                                <Select
                                    ariaLabel="技能排序"
                                    className="w-28"
                                    value={sort}
                                    options={sortOptions}
                                    onChange={(value: SkillSort) => {
                                        setSort(value);
                                        setPage(1);
                                    }}
                                />
                                {filtersActive ? (
                                    <Button size="small" icon={<RotateCcw className="size-3.5" />} onClick={resetFilters}>
                                        重置
                                    </Button>
                                ) : null}
                            </div>
                        </div>
                    </section>

                    {/* 5. 16:10 卡片网格 */}
                    {loading && !skills.length ? (
                        <SkillSkeleton />
                    ) : loadError ? (
                        <div className="mt-4">
                            <WorkspaceErrorState compact description={loadError} onRetry={reload} />
                        </div>
                    ) : skills.length ? (
                        <section className={cn("libtv-skill-grid", loading && "opacity-75")} aria-label="技能卡片列表" aria-busy={loading}>
                            {skills.map((skill, index) => {
                                const rootId = curation?.enabled ? effectiveCurationRoot(skill, curation) : "";
                                const rootLabel = rootId ? curationRoots.find((root) => root.id === rootId)?.name : undefined;
                                return (
                                    <SkillCard
                                        key={skill.skillId}
                                        skill={skill}
                                        cover={covers.get(skill.skillId)}
                                        categoryLabel={rootLabel || skillCategoryLabel(skill.tag, categories)}
                                        selected={selectedSkill?.skillId === skill.skillId}
                                        libraryCategories={libraryCategories}
                                        canCategorize={isLibraryScope}
                                        canManage={isAdmin && skill.isOwner}
                                        loading={mutatingID === skill.skillId}
                                        style={{ "--libtv-card-index": Math.min(index, 12) } as CSSProperties}
                                        onOpen={() => void openSkill(skill)}
                                        onUse={() => void chooseSkillToUse(skill)}
                                        onAdd={() => void toggleAdded(skill)}
                                        onLike={() => void toggleLiked(skill)}
                                        onEdit={() => void openEditor(skill)}
                                        onOpenWorkbench={() => openWorkbench(skill)}
                                        onDelete={() => confirmDelete(skill)}
                                        onSetLibraryCategory={(categoryId) => void assignLibraryCategory(skill, categoryId)}
                                    />
                                );
                            })}
                        </section>
                    ) : (
                        <section className="libtv-skill-empty">
                            <Sparkles aria-hidden="true" />
                            <h2>
                                {filtersActive
                                    ? search.trim()
                                        ? `没有找到与「${search.trim()}」相关的技能`
                                        : "没有符合筛选条件的技能"
                                    : scope === "created"
                                      ? "还没有创建技能"
                                      : scope === "favorites"
                                        ? "还没有收藏的技能"
                                        : "这里还没有技能"}
                            </h2>
                            <p>
                                {filtersActive
                                    ? "换一个关键词或分类，或重置筛选后浏览全部。"
                                    : scope === "mine"
                                      ? "去技能广场点击「使用」或「加入」后会自动出现在这里。"
                                      : "点击行业推荐技能包快速开启专业工作流。"}
                            </p>
                            <div className="libtv-skill-empty-actions">
                                {filtersActive ? (
                                    <Button onClick={resetFilters}>清除筛选</Button>
                                ) : scope !== "public" ? (
                                    <Button type="primary" onClick={() => selectScope("public")}>
                                        去技能广场看看
                                    </Button>
                                ) : (
                                    <Button type="primary" icon={<Sparkles className="size-4" />} onClick={() => setRecommendationsOpen(true)}>
                                        按行业推荐安装
                                    </Button>
                                )}
                                {isAdmin ? (
                                    <Button icon={<Plus className="size-4" />} onClick={() => setInstallOpen(true)}>
                                        导入技能
                                    </Button>
                                ) : null}
                            </div>
                        </section>
                    )}

                    <PaginationBar
                        current={page}
                        pageSize={pageSize}
                        total={total}
                        itemLabel="个"
                        pageSizeOptions={[24, 48, 72]}
                        onChange={(nextPage, nextPageSize) => {
                            setPage(nextPageSize !== pageSize ? 1 : nextPage);
                            setPageSize(nextPageSize);
                        }}
                    />
                </div>
            </WorkspacePage>

            {/* 保留全部既有弹窗与抽屉 */}
            <AppModal
                open={categoryEditorOpen}
                title={
                    <div className="skills-library-category-title">
                        <span className="skills-library-category-title-icon">
                            <FolderPlus className="size-4" aria-hidden="true" />
                        </span>
                        <span>
                            <small>技能库整理</small>
                            <strong>新建分类</strong>
                        </span>
                    </div>
                }
                className="library-modal skills-library-category-modal"
                width="min(480px, calc(100vw - 32px))"
                centered
                okText="创建分类"
                cancelText="取消"
                okButtonProps={{ disabled: !categoryName.trim() }}
                confirmLoading={categorySaving}
                onOk={() => void saveLibraryCategory()}
                onCancel={() => setCategoryEditorOpen(false)}
                destroyOnHidden
            >
                <div className="skills-library-category-editor">
                    <div className="skills-library-category-field">
                        <label htmlFor="skills-library-category-name">分类名称</label>
                        <Input
                            id="skills-library-category-name"
                            autoFocus
                            maxLength={64}
                            showCount
                            value={categoryName}
                            onChange={(event) => setCategoryName(event.target.value)}
                            onPressEnter={() => void saveLibraryCategory()}
                            placeholder="例如：角色设定、分镜、宣发"
                        />
                        <span className="skills-library-category-field-hint">最多 64 个字符；名称不能与当前可用分类重名。</span>
                    </div>
                    {isAdmin ? (
                        <div className="skills-library-category-scope">
                            <span className="skills-library-category-field-label">分类范围</span>
                            <div className="skills-library-category-scope-options" role="group" aria-label="分类范围">
                                <button
                                    type="button"
                                    className={`skills-library-category-scope-option${categoryScope === "personal" ? " is-active" : ""}`}
                                    aria-pressed={categoryScope === "personal"}
                                    onClick={() => setCategoryScope("personal")}
                                >
                                    <span className="skills-library-category-scope-icon">
                                        <UserRound className="size-4" aria-hidden="true" />
                                    </span>
                                    <span className="skills-library-category-scope-copy">
                                        <strong>个人分类</strong>
                                        <small>仅你自己可见和使用</small>
                                    </span>
                                    {categoryScope === "personal" ? <Check className="skills-library-category-scope-check size-4" aria-hidden="true" /> : null}
                                </button>
                                <button
                                    type="button"
                                    className={`skills-library-category-scope-option${categoryScope === "platform" ? " is-active" : ""}`}
                                    aria-pressed={categoryScope === "platform"}
                                    onClick={() => setCategoryScope("platform")}
                                >
                                    <span className="skills-library-category-scope-icon">
                                        <Globe2 className="size-4" aria-hidden="true" />
                                    </span>
                                    <span className="skills-library-category-scope-copy">
                                        <strong>平台分类</strong>
                                        <small>所有用户可见、可分配</small>
                                    </span>
                                    {categoryScope === "platform" ? <Check className="skills-library-category-scope-check size-4" aria-hidden="true" /> : null}
                                </button>
                            </div>
                        </div>
                    ) : null}
                    <div className={`skills-library-category-note${categoryScope === "platform" && isAdmin ? " is-platform" : ""}`}>
                        <Info className="size-4" aria-hidden="true" />
                        <p>
                            {categoryScope === "platform" && isAdmin
                                ? "平台分类对所有用户可见、可分配，并可用于各自的技能库和画布 Agent；不会替换技能广场分类。"
                                : "个人分类只影响你的技能库和画布 Agent。短剧影视、电商营销是技能广场的共享分类。"}
                        </p>
                    </div>
                </div>
            </AppModal>

            <SkillDetailModal
                skill={activeSkill}
                loading={detailLoading}
                mutating={Boolean(activeSkill && mutatingID === activeSkill.skillId)}
                categories={categories}
                onClose={closeDetailModal}
                onAdd={(skill) => void toggleAdded(skill)}
                onLike={(skill) => void toggleLiked(skill)}
                onEdit={(skill) => void openEditor(skill)}
                onOpenWorkbench={openWorkbench}
                onSync={(skill) => void synchronizeSkill(skill)}
            />

            {isAdmin ? (
                <SkillInstallModal
                    open={installOpen}
                    onClose={() => setInstallOpen(false)}
                    onInstalled={(skill) => {
                        setInstallOpen(false);
                        setActiveSkill(skill);
                        reload();
                    }}
                    onManualCreate={() => {
                        setInstallOpen(false);
                        void openEditor();
                    }}
                />
            ) : null}

            <SkillRecommendationsModal
                open={recommendationsOpen}
                onClose={() => setRecommendationsOpen(false)}
                onInstalled={(installed) => {
                    if (installed.length) {
                        reload();
                        refreshCounts();
                    }
                }}
            />

            {isAdmin ? (
                <SkillEditorDrawer
                    open={editorOpen}
                    skill={editingSkill}
                    onClose={() => setEditorOpen(false)}
                    onSaved={(skill) => {
                        setEditorOpen(false);
                        setEditingSkill(null);
                        setActiveSkill(skill);
                        reload();
                    }}
                />
            ) : null}
        </>
    );
}

function SkillCard({
    skill,
    cover,
    categoryLabel,
    selected,
    libraryCategories,
    canCategorize,
    canManage,
    loading,
    style,
    onOpen,
    onUse,
    onAdd,
    onLike,
    onEdit,
    onOpenWorkbench,
    onDelete,
    onSetLibraryCategory,
}: {
    skill: Skill;
    cover?: SkillCoverSources;
    categoryLabel: string;
    selected: boolean;
    libraryCategories: SkillLibraryCategory[];
    canCategorize: boolean;
    canManage: boolean;
    loading: boolean;
    style: CSSProperties;
    onOpen: () => void;
    onUse: () => void;
    onAdd: () => void;
    onLike: () => void;
    onEdit: () => void;
    onOpenWorkbench: () => void;
    onDelete: () => void;
    onSetLibraryCategory: (categoryId: string) => void;
}) {
    const Icon = categoryIconOf(skill.tag);
    const purpose = describeSkill(skill);
    const guideSlug = skillGuideSlug(skill.skillId);
    const previewVideo = skillPreviewVideoUrl(skill.skillId);
    const hasVideoMedia = Boolean(previewVideo || skill.showcaseMedia?.some((item) => item.type === "video"));

    const [coverStep, setCoverStep] = useState<0 | 1 | 2 | 3>(0);
    const [videoPlaying, setVideoPlaying] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);

    const coverSrc = cover ? (coverStep === 0 ? cover.primary : coverStep === 1 ? cover.fallback : coverStep === 2 ? cover.svgFallback : "") : "";

    const startPreviewVideo = () => {
        if (!previewVideo || !videoRef.current) return;
        if (!videoRef.current.src) videoRef.current.src = previewVideo;
        void videoRef.current
            .play()
            .then(() => setVideoPlaying(true))
            .catch(() => undefined);
    };

    const stopPreviewVideo = () => {
        if (!videoRef.current) return;
        videoRef.current.pause();
        setVideoPlaying(false);
    };

    const menuItems: NonNullable<MenuProps["items"]> = [
        { key: "detail", label: "查看技能包详情" },
        ...(canCategorize
            ? [
                  {
                      key: "category-sub",
                      label: "移入分类",
                      children: [
                          { key: "cat:__uncategorized__", label: "未分类" },
                          ...libraryCategories.map((cat) => ({
                              key: `cat:${cat.id}`,
                              label: cat.name,
                          })),
                      ],
                  },
              ]
            : []),
        ...(canManage
            ? [
                  { key: "workbench", label: skill.sourceType === "github" ? "技能工作台查看" : "技能工作台编辑" },
                  { key: "edit", label: "编辑技能信息" },
                  { type: "divider" as const },
                  { key: "delete", label: "删除技能", danger: true },
              ]
            : !skill.isOwner
              ? [{ key: "toggle-added", label: skill.isAdded ? "从我的技能移除" : "加入我的技能", disabled: loading }]
              : []),
    ];

    const handleMenuClick: MenuProps["onClick"] = ({ key }) => {
        if (key === "detail") onOpen();
        else if (key === "workbench") onOpenWorkbench();
        else if (key === "edit") onEdit();
        else if (key === "delete") onDelete();
        else if (key === "toggle-added") onAdd();
        else if (key.startsWith("cat:")) {
            const targetId = key.slice(4);
            onSetLibraryCategory(targetId === "__uncategorized__" ? "" : targetId);
        }
    };

    return (
        <article
            style={style}
            className={cn("libtv-skill-card", selected && "is-selected")}
            onMouseEnter={startPreviewVideo}
            onMouseLeave={stopPreviewVideo}
        >
            <button
                type="button"
                className={`libtv-skill-cover libtv-skill-cover--${skill.tag in cardArtLabels ? skill.tag : "others"}`}
                onClick={onOpen}
                aria-label={`查看技能详情：${skill.skillName}`}
            >
                <span className="libtv-card-art" aria-hidden="true">
                    <Icon />
                    <strong>{cardArtLabels[skill.tag] ?? "SKILL"}</strong>
                </span>
                {coverSrc ? (
                    <img
                        src={coverSrc}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={() => setCoverStep((step) => (step < 3 ? ((step + 1) as 1 | 2 | 3) : 3))}
                    />
                ) : null}
                {previewVideo ? (
                    <video
                        ref={videoRef}
                        className={videoPlaying ? "is-playing" : undefined}
                        muted
                        loop
                        playsInline
                        preload="none"
                        aria-hidden="true"
                        tabIndex={-1}
                    />
                ) : null}
                <span className="libtv-cover-badges">
                    <span className="libtv-badge">{categoryLabel}</span>
                    <span className="flex items-center gap-1">
                        {hasVideoMedia ? (
                            <span className="libtv-badge is-video">
                                <Play aria-hidden="true" />
                                视频预览
                            </span>
                        ) : null}
                        {skill.isPrivate ? (
                            <span className="libtv-badge" title="仅自己可见">
                                <Lock aria-hidden="true" />
                            </span>
                        ) : null}
                    </span>
                </span>
            </button>

            <div className="libtv-skill-body">
                <div className="libtv-skill-title-row">
                    <button type="button" className="libtv-skill-title" onClick={onOpen} title={skill.skillName}>
                        <h3>{skill.skillName}</h3>
                    </button>
                </div>
                <button type="button" className="libtv-skill-purpose" onClick={onOpen}>
                    {skill.description || purpose.promise}
                </button>
                <div className="libtv-skill-io">
                    <span title={`输入：${purpose.input}`}>输入：{purpose.input}</span>
                    <span className="libtv-skill-io-arrow" aria-hidden="true">
                        →
                    </span>
                    <span className="libtv-skill-io-out" title={`输出：${purpose.output}`}>
                        {purpose.output}
                    </span>
                </div>
            </div>

            <div className="libtv-skill-footer">
                <div className="libtv-skill-stats">
                    <Tooltip title={skill.isLike ? "取消收藏" : "收藏此技能"}>
                        <button
                            type="button"
                            disabled={loading}
                            className={cn("libtv-card-favorite", skill.isLike && "is-liked")}
                            aria-pressed={skill.isLike}
                            aria-label={`${skill.isLike ? "取消收藏" : "收藏"} ${skill.skillName}`}
                            onClick={onLike}
                        >
                            <Heart aria-hidden="true" />
                            <span>{formatSkillCount(skill.likeCount)}</span>
                        </button>
                    </Tooltip>
                    {guideSlug ? (
                        <Link to={`/skills/guide/${encodeURIComponent(guideSlug)}`} className="libtv-card-guide">
                            <BookOpen aria-hidden="true" />
                            <span>详情指南</span>
                        </Link>
                    ) : null}
                </div>

                <div className="libtv-card-right-actions">
                    <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: menuItems, onClick: handleMenuClick }}>
                        <button type="button" className="libtv-card-more" aria-label={`${skill.skillName} 更多操作`} title="更多操作">
                            <MoreHorizontal aria-hidden="true" />
                        </button>
                    </Dropdown>
                    <button type="button" className={cn("libtv-card-use", selected && "is-selected")} disabled={loading} onClick={onUse}>
                        {loading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : selected ? <Check aria-hidden="true" /> : null}
                        <span>{selected ? "已选用" : "使用"}</span>
                    </button>
                </div>
            </div>
        </article>
    );
}

function SkillSkeleton() {
    return (
        <div className="libtv-skill-grid" aria-busy="true" aria-label="正在加载技能">
            {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="libtv-skill-skeleton" />
            ))}
        </div>
    );
}
