import { useMemo, useState } from "react";
import { Check, Flame, Info, Search, X } from "lucide-react";

import {
    DRAMA_STYLE_CATEGORIES,
    DRAMA_STYLE_COLLECTIONS,
    DRAMA_STYLES,
    DRAMA_STYLE_FORMS,
    DRAMA_STYLE_THEMES,
    filterDramaStyles,
    findDramaStyle,
    getDramaStyleComposition,
    parseDramaStyleId,
    updateDramaStyleComposition,
    type DramaStyleCategory,
    type DramaStyleCollection,
    type DramaStyleFormId,
    type DramaStyleThemeId,
} from "@/lib/drama/drama-styles";

import { DramaStyleDetailModal } from "./style-detail-modal";
import "./style-composition.css";

type CategoryKey = "all" | "hot" | DramaStyleCategory;
export type StyleCompositionPickerProps = { value: string; onChange: (id: string) => void; disabled?: boolean; compact?: boolean };

/** 紧凑模式供造型编辑复用；受控值仍是可持久化的 styleId，不保存额外的轴状态。 */
export function StyleCompositionPicker({ value, onChange, disabled = false, compact = true }: StyleCompositionPickerProps) {
    const composition = getDramaStyleComposition(value);
    const selected = findDramaStyle(value);
    const preset = Boolean(selected && !parseDramaStyleId(value));
    const disabledReason = disabled ? "正在保存或生成，请稍候再调整风格" : undefined;
    const selectForm = (formId: DramaStyleFormId) => onChange(updateDramaStyleComposition(value, { formId }));
    const selectTheme = (themeId: DramaStyleThemeId) => onChange(updateDramaStyleComposition(value, { themeId }));

    return (
        <div className={`drama-style-composition${compact ? " is-compact" : ""}`}>
            {preset ? <p className="drama-style-composition-note">当前使用预设「{selected?.name}」。下方为对应的组合起点，修改任一项后应用新的自由组合。</p> : null}
            {compact ? (
                <div className="drama-style-composition-fields">
                    <label className="drama-style-composition-field" title={disabledReason}>
                        <span>表现形式</span>
                        <select aria-label="表现形式" value={composition?.formId || ""} disabled={disabled} onChange={(event) => selectForm(event.target.value as DramaStyleFormId)}>
                            <option value="" disabled>
                                选择表现形式
                            </option>
                            {DRAMA_STYLE_FORMS.map((form) => (
                                <option key={form.id} value={form.id}>
                                    {form.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="drama-style-composition-field" title={disabledReason}>
                        <span>题材</span>
                        <select aria-label="题材" value={composition?.themeId || ""} disabled={disabled} onChange={(event) => selectTheme(event.target.value as DramaStyleThemeId)}>
                            <option value="" disabled>
                                选择题材
                            </option>
                            {DRAMA_STYLE_THEMES.map((theme) => (
                                <option key={theme.id} value={theme.id}>
                                    {theme.name}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            ) : (
                <>
                    <fieldset className="drama-style-composition-axis" disabled={disabled}>
                        <legend>
                            表现形式 <span>决定画面如何呈现</span>
                        </legend>
                        <div className="drama-style-composition-forms" role="group" aria-label="表现形式">
                            {DRAMA_STYLE_FORMS.map((form) => (
                                <button key={form.id} type="button" className="drama-style-composition-form" aria-pressed={composition?.formId === form.id} disabled={disabled} title={disabledReason || form.description} onClick={() => selectForm(form.id)}>
                                    <strong>{form.name}</strong>
                                    <span>{form.description}</span>
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    <fieldset className="drama-style-composition-axis" disabled={disabled}>
                        <legend>
                            题材 <span>决定世界、色调与服化道</span>
                        </legend>
                        <div className="drama-style-composition-themes" role="group" aria-label="题材">
                            {DRAMA_STYLE_THEMES.map((theme) => (
                                <button
                                    key={theme.id}
                                    type="button"
                                    className="drama-style-composition-theme"
                                    aria-pressed={composition?.themeId === theme.id}
                                    disabled={disabled}
                                    title={disabledReason || theme.description}
                                    onClick={() => selectTheme(theme.id)}
                                >
                                    {theme.name}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                </>
            )}
            <p className="drama-style-composition-selection" role="status">
                {selected ? (
                    <>
                        当前{preset ? "预设" : "组合"} <strong>{selected.name}</strong>
                    </>
                ) : (
                    "选择表现形式与题材，自由组合视觉风格"
                )}
            </p>
        </div>
    );
}

/** 预设单击即应用；自由组合保留为进阶入口，筛选不会改变项目已选风格。 */
export function DramaStylePicker({ value, onChange, disabled = false }: Omit<StyleCompositionPickerProps, "compact">) {
    const [category, setCategory] = useState<CategoryKey>("all");
    const [collection, setCollection] = useState<"all" | DramaStyleCollection>("all");
    const [query, setQuery] = useState("");
    const styles = useMemo(() => filterDramaStyles(category, query, collection), [category, query, collection]);
    const selected = findDramaStyle(value);
    const [detailId, setDetailId] = useState<string | null>(null);
    const counts = useMemo(() => Object.fromEntries(DRAMA_STYLE_CATEGORIES.map((item) => [item.key, filterDramaStyles(item.key, query, collection).length])), [query, collection]);
    return (
        <section className="drama-styles">
            <div className="drama-styles-head">
                <div className="min-w-0">
                    <h2>视觉风格</h2>
                    <p>{DRAMA_STYLES.length} 个风格预设，选中后应用于短剧策划、角色场景、图片与视频</p>
                </div>
                {selected ? (
                    <button type="button" className="drama-styles-detail-link" onClick={() => setDetailId(selected.id)}>
                        查看风格详情
                    </button>
                ) : null}
            </div>
            <div className="drama-style-presets">
                <div className="drama-style-presets-body">
                    <label className="drama-search drama-styles-search">
                        <Search className="size-3.5 shrink-0 opacity-40" />
                        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索风格，如 水墨、毛线、赛博" aria-label="搜索风格预设" />
                        {query ? (
                            <button type="button" onClick={() => setQuery("")} aria-label="清空搜索">
                                <X className="size-3.5 opacity-40" />
                            </button>
                        ) : null}
                    </label>
                    <div className="drama-styles-tabs" role="tablist" aria-label="风格预设分类">
                        {DRAMA_STYLE_CATEGORIES.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                role="tab"
                                aria-selected={category === item.key}
                                className="drama-styles-tab"
                                onClick={() => {
                                    setCategory(item.key);
                                }}
                            >
                                {item.key === "hot" ? <Flame className="size-3.5" /> : null}
                                {item.label}
                                <span>{counts[item.key]}</span>
                            </button>
                        ))}
                    </div>
                    <div className="drama-style-collections" role="group" aria-label="风格系列">
                        {[["all", "全部系列"], ...DRAMA_STYLE_COLLECTIONS].map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                className="drama-style-composition-theme"
                                aria-pressed={collection === key}
                                onClick={() => {
                                    setCollection(key as "all" | DramaStyleCollection);
                                    setCategory("all");
                                }}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <p className="drama-style-composition-selection" role="status">
                        {selected ? (
                            <>
                                当前风格：<strong>{selected.name}</strong> ·{" "}
                            </>
                        ) : null}
                        找到 {styles.length} 个预设
                    </p>
                    <div className="drama-style-grid thin-scrollbar" role="group" aria-label="风格预设">
                        {styles.map((style) => {
                            const active = style.id === value;
                            return (
                                <div key={style.id} className="drama-style" data-active={active || undefined}>
                                    <button type="button" aria-pressed={active} className="drama-style-pick" disabled={disabled} onClick={() => onChange(style.id)} title={disabled ? "正在保存，请稍候再调整风格" : style.description}>
                                        <span className="drama-style-swatch">
                                            <img className="drama-style-cover-image" src={style.cover} alt={`${style.name}风格封面`} loading="lazy" decoding="async" width={640} height={800} />
                                            {style.hot ? (
                                                <span className="drama-style-hot" title="精选">
                                                    <Flame className="size-2.5" />
                                                </span>
                                            ) : null}
                                            {active ? (
                                                <span className="drama-style-check">
                                                    <Check className="size-3" />
                                                </span>
                                            ) : null}
                                            <span className="drama-style-overlay">
                                                <span className="drama-style-name">{style.name}</span>
                                                <span className="drama-style-tags">{style.tags.join(" · ")}</span>
                                            </span>
                                        </span>
                                    </button>
                                    <button type="button" className="drama-style-info" aria-label={`查看“${style.name}”详情`} title="查看详情" onClick={() => setDetailId(style.id)}>
                                        <Info className="size-3" />
                                    </button>
                                </div>
                            );
                        })}
                        {!styles.length ? (
                            <div className="drama-style-no-results">
                                没有符合条件的风格。
                                <button
                                    type="button"
                                    onClick={() => {
                                        setQuery("");
                                        setCategory("all");
                                        setCollection("all");
                                    }}
                                >
                                    清除筛选
                                </button>
                            </div>
                        ) : null}
                    </div>
                </div>
            </div>
            <details className="drama-style-presets">
                <summary>
                    自由组合<span>分别调整表现形式与题材</span>
                </summary>
                <div className="drama-style-presets-body">
                    <StyleCompositionPicker value={value} onChange={onChange} disabled={disabled} compact={false} />
                </div>
            </details>
            <DramaStyleDetailModal
                styleId={detailId}
                selectedId={value}
                onClose={() => setDetailId(null)}
                onNavigate={setDetailId}
                navigationIds={styles.map((style) => style.id)}
                disabled={disabled}
                onUse={(id) => {
                    onChange(id);
                    setDetailId(null);
                }}
            />
        </section>
    );
}
