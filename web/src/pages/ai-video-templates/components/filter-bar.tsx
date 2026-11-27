import { memo, useEffect, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { CATEGORIES } from "./categories";

export type TemplateSort = "hot" | "new" | "plays";
export type TemplatePeriod = "all" | "today" | "week" | "month";

type FilterBarProps = {
    period: TemplatePeriod;
    onPeriodChange: (period: TemplatePeriod) => void;
    activeCategory: string;
    onCategoryChange: (category: string) => void;
    sort: TemplateSort;
    onSortChange: (sort: TemplateSort) => void;
};

const SORTS: readonly { id: TemplateSort; label: string }[] = [
    { id: "hot", label: "最热" },
    { id: "new", label: "最新" },
    { id: "plays", label: "最多播放" },
];

const PERIODS: readonly { id: TemplatePeriod; label: string }[] = [
    { id: "all", label: "全部时间" },
    { id: "today", label: "今日" },
    { id: "week", label: "本周" },
    { id: "month", label: "本月" },
];

/** 头部居中搜索胶囊，带防抖和快捷分类词建议。 */
export const SearchField = memo(function SearchField({ searchQuery, onSearchChange }: { searchQuery: string; onSearchChange: (query: string) => void }) {
    const [value, setValue] = useState(searchQuery);
    const [focused, setFocused] = useState(false);

    useEffect(() => {
        setValue(searchQuery);
    }, [searchQuery]);

    useEffect(() => {
        const handle = setTimeout(() => onSearchChange(value.trim()), 220);
        return () => clearTimeout(handle);
    }, [value, onSearchChange]);

    return (
        <div
            className="aivt-search"
            onFocus={() => setFocused(true)}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
            }}
        >
            <Search aria-hidden="true" />
            <input
                type="search"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="搜索模板名称、品类或镜头风格…"
                aria-label="搜索模板名称、品类或镜头风格"
                enterKeyHint="search"
            />
            {value && (
                <button type="button" className="aivt-search-clear" onClick={() => setValue("")} aria-label="清除搜索">
                    <X aria-hidden="true" />
                </button>
            )}
            {focused && !value && (
                <div className="aivt-search-suggestions">
                    {CATEGORIES.filter((category) => category.id !== "all")
                        .slice(0, 6)
                        .map((category) => (
                            <button
                                key={category.id}
                                type="button"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => {
                                    setValue(category.label);
                                    setFocused(false);
                                }}
                            >
                                {category.label}
                            </button>
                        ))}
                </div>
            )}
        </div>
    );
});

export const FilterBar = memo(function FilterBar({ activeCategory, onCategoryChange, sort, onSortChange, period, onPeriodChange }: FilterBarProps) {
    const activeRef = useRef<HTMLButtonElement>(null);
    const [indicator, setIndicator] = useState({ left: 0, width: 0 });

    useEffect(() => {
        const pill = activeRef.current;
        const track = pill?.parentElement;
        if (!pill || !track) return;
        const update = () => setIndicator({ left: pill.offsetLeft, width: pill.offsetWidth });
        update();
        const observer = new ResizeObserver(update);
        observer.observe(track);
        observer.observe(pill);
        return () => observer.disconnect();
    }, [activeCategory]);

    useEffect(() => {
        const pill = activeRef.current;
        const track = pill?.parentElement;
        if (!pill || !track) return;
        const left = pill.offsetLeft - (track.clientWidth - pill.offsetWidth) / 2;
        track.scrollTo({ left: Math.max(0, left) });
    }, [activeCategory]);

    return (
        <div className="aivt-filterbar" data-aivt-sticky>
            <nav className="aivt-pills" aria-label="模板分类" data-aivt-hscroll>
                <span className="aivt-pill-indicator" aria-hidden="true" style={{ width: indicator.width, transform: `translateX(${indicator.left}px)` }} />
                {CATEGORIES.map((category) => {
                    const active = activeCategory === category.id;
                    return (
                        <button
                            key={category.id}
                            ref={active ? activeRef : undefined}
                            type="button"
                            className={`aivt-pill${active ? " is-active" : ""}`}
                            aria-pressed={active}
                            onClick={() => onCategoryChange(category.id)}
                        >
                            {category.label}
                        </button>
                    );
                })}
            </nav>
            <div className="aivt-filter-controls">
                <label className="aivt-sort">
                    <span className="sr-only">时间范围</span>
                    <select value={period} onChange={(event) => onPeriodChange(event.target.value as TemplatePeriod)} aria-label="时间范围">
                        {PERIODS.map((option) => (
                            <option key={option.id} value={option.id}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    <ChevronDown aria-hidden="true" />
                </label>
                <label className="aivt-sort">
                    <span className="sr-only">排序方式</span>
                    <select value={sort} onChange={(event) => onSortChange(event.target.value as TemplateSort)} aria-label="排序方式">
                        {SORTS.map((option) => (
                            <option key={option.id} value={option.id}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    <ChevronDown aria-hidden="true" />
                </label>
            </div>
        </div>
    );
});
