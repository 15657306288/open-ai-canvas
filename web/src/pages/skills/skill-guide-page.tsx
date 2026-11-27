import { ArrowLeft, CheckCircle2, LoaderCircle, Plus, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";

import { WorkspacePage } from "@/components/layout/workspace-page";
import { currentLocale } from "@/i18n";
import {
    allSkillGuideEntries,
    resolveSkillCoverSources,
    skillIdForGuideSlug,
    skillPreviewVideoUrl,
} from "@/pages/skills/skill-purpose";
import { useAppearanceStore } from "@/stores/use-appearance-store";

import "./skill-guide.css";

type SkillGuideProblem = {
    pain: string;
    solve: string;
};

type SkillGuideFaq = {
    q: string;
    a: string;
};

type SkillGuideContent = {
    title: string;
    metaDescription?: string;
    oneLiner: string;
    intro?: string[];
    example?: {
        input: string;
        output: string;
    };
    scenarios?: string[];
    problems?: SkillGuideProblem[];
    steps?: string[];
    faq?: SkillGuideFaq[];
    keywords?: string[];
};

type RelatedGuideItem = {
    skillId: string;
    slug: string;
    title: string;
    cover: string;
};

const zhGuideModules = import.meta.glob<SkillGuideContent>("../../content/skill-pages/zh-CN/*.json", { import: "default" });
const enGuideModules = import.meta.glob<SkillGuideContent>("../../content/skill-pages/en-US/*.json", { import: "default" });

function findGuideLoader(skillId: string, preferEnglish: boolean): (() => Promise<SkillGuideContent>) | undefined {
    const suffix = `/${skillId}.json`;
    const primary = preferEnglish ? enGuideModules : zhGuideModules;
    const secondary = preferEnglish ? zhGuideModules : enGuideModules;

    for (const [key, loader] of Object.entries(primary)) {
        if (key.endsWith(suffix)) return loader;
    }
    for (const [key, loader] of Object.entries(secondary)) {
        if (key.endsWith(suffix)) return loader;
    }
    return undefined;
}

function replaceBrand(text: string | undefined, brandName: string): string {
    if (!text) return "";
    return text.replaceAll("{brand}", brandName);
}

function applyBrandToGuide(guide: SkillGuideContent, brandName: string): SkillGuideContent {
    return {
        title: replaceBrand(guide.title, brandName),
        metaDescription: replaceBrand(guide.metaDescription, brandName),
        oneLiner: replaceBrand(guide.oneLiner, brandName),
        intro: guide.intro?.map((line) => replaceBrand(line, brandName)),
        example: guide.example
            ? {
                  input: replaceBrand(guide.example.input, brandName),
                  output: replaceBrand(guide.example.output, brandName),
              }
            : undefined,
        scenarios: guide.scenarios?.map((line) => replaceBrand(line, brandName)),
        problems: guide.problems?.map((item) => ({
            pain: replaceBrand(item.pain, brandName),
            solve: replaceBrand(item.solve, brandName),
        })),
        steps: guide.steps?.map((step) => replaceBrand(step, brandName)),
        faq: guide.faq?.map((item) => ({
            q: replaceBrand(item.q, brandName),
            a: replaceBrand(item.a, brandName),
        })),
        keywords: guide.keywords,
    };
}

export default function SkillGuidePage() {
    const { slug = "" } = useParams<{ slug: string }>();
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const preferEnglish = currentLocale().toLowerCase().startsWith("en");

    const skillId = useMemo(() => skillIdForGuideSlug(slug) || slug, [slug]);
    const [rawGuide, setRawGuide] = useState<SkillGuideContent | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [coverStep, setCoverStep] = useState<0 | 1 | 2>(0);
    const [relatedGuides, setRelatedGuides] = useState<RelatedGuideItem[]>([]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setNotFound(false);
        setCoverStep(0);

        const loader = findGuideLoader(skillId, preferEnglish);
        if (!loader) {
            setRawGuide(null);
            setNotFound(true);
            setLoading(false);
            return;
        }

        loader()
            .then((content) => {
                if (cancelled) return;
                setRawGuide(content);
                setNotFound(false);
            })
            .catch(() => {
                if (cancelled) return;
                setRawGuide(null);
                setNotFound(true);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [skillId, preferEnglish]);

    // 加载 6 个相关技能指南的标题与封面
    useEffect(() => {
        let cancelled = false;
        const entries = allSkillGuideEntries();
        const currentIndex = entries.findIndex((entry) => entry.slug === slug || entry.skillId === skillId);
        const start = currentIndex >= 0 ? (currentIndex + 1) % entries.length : 0;
        const picked: Array<{ skillId: string; slug: string }> = [];
        for (let offset = 0; offset < entries.length && picked.length < 6; offset += 1) {
            const candidate = entries[(start + offset) % entries.length];
            if (candidate && candidate.skillId !== skillId) picked.push(candidate);
        }

        void Promise.all(
            picked.map(async (entry) => {
                const loader = findGuideLoader(entry.skillId, preferEnglish);
                let title = entry.slug.replace(/-/g, " ");
                if (loader) {
                    try {
                        const loaded = await loader();
                        if (loaded?.title) title = replaceBrand(loaded.title, brandName);
                    } catch {
                        // 忽略单条相关指南加载失败。
                    }
                }
                const cover = resolveSkillCoverSources(entry.skillId, "others", "sm").primary;
                return { skillId: entry.skillId, slug: entry.slug, title, cover };
            }),
        ).then((items) => {
            if (!cancelled) setRelatedGuides(items);
        });

        return () => {
            cancelled = true;
        };
    }, [slug, skillId, preferEnglish, brandName]);

    const guide = useMemo(() => (rawGuide ? applyBrandToGuide(rawGuide, brandName) : null), [rawGuide, brandName]);
    const coverSources = useMemo(() => resolveSkillCoverSources(skillId, "others", "full"), [skillId]);
    const coverSrc = coverStep === 0 ? coverSources.primary : coverStep === 1 ? coverSources.fallback : coverSources.svgFallback;
    const previewVideo = skillPreviewVideoUrl(skillId);
    const useTarget = `/skills?open=${encodeURIComponent(slug || skillId)}`;

    return (
        <WorkspacePage className="skill-guide-page" fluid>
            <div className="skill-guide-shell">
                <Link to="/skills" className="skill-guide-back">
                    <ArrowLeft aria-hidden="true" />
                    <span>返回技能库</span>
                </Link>

                {loading ? (
                    <div className="skill-guide-state" role="status">
                        <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
                        <p>正在加载技能指南…</p>
                    </div>
                ) : notFound || !guide ? (
                    <div className="skill-guide-state">
                        <h1>未找到该技能的使用指南</h1>
                        <p>该指南可能尚未发布或链接地址有误，你可以回到技能库继续浏览全部技能。</p>
                        <Link to="/skills" className="skill-guide-cta">
                            回到技能库
                        </Link>
                    </div>
                ) : (
                    <article>
                        <header className="skill-guide-hero">
                            <span className="skill-guide-eyebrow">
                                <Sparkles className="size-3.5" aria-hidden="true" />
                                {brandName} · 技能使用指南
                            </span>
                            <h1>{guide.title}</h1>
                            <p className="skill-guide-oneliner">{guide.oneLiner}</p>
                            {guide.keywords && guide.keywords.length > 0 ? (
                                <div className="skill-guide-keywords">
                                    {guide.keywords.map((keyword) => (
                                        <span key={keyword} className="skill-guide-keyword">
                                            {keyword}
                                        </span>
                                    ))}
                                </div>
                            ) : null}
                            <div className="skill-guide-hero-actions">
                                <Link to={useTarget} className="skill-guide-cta">
                                    <Sparkles aria-hidden="true" />
                                    <span>立即使用此技能</span>
                                </Link>
                            </div>
                        </header>

                        <div className="skill-guide-media">
                            {previewVideo ? (
                                <video src={previewVideo} poster={coverSrc} controls muted loop playsInline preload="metadata" />
                            ) : (
                                <img
                                    src={coverSrc}
                                    alt={guide.title}
                                    onError={() => setCoverStep((step) => (step < 2 ? ((step + 1) as 1 | 2) : 2))}
                                />
                            )}
                        </div>

                        {guide.intro && guide.intro.length > 0 ? (
                            <section className="skill-guide-section skill-guide-intro">
                                <h2>技能简介</h2>
                                {guide.intro.map((paragraph, index) => (
                                    <p key={index}>{paragraph}</p>
                                ))}
                            </section>
                        ) : null}

                        {guide.example ? (
                            <section className="skill-guide-section">
                                <h2>输入与输出示例</h2>
                                <dl className="skill-guide-example">
                                    <div>
                                        <dt>示例输入</dt>
                                        <dd>{guide.example.input}</dd>
                                    </div>
                                    <div>
                                        <dt>预期输出</dt>
                                        <dd>{guide.example.output}</dd>
                                    </div>
                                </dl>
                            </section>
                        ) : null}

                        {guide.scenarios && guide.scenarios.length > 0 ? (
                            <section className="skill-guide-section">
                                <h2>适用创作场景</h2>
                                <ul className="skill-guide-scenarios">
                                    {guide.scenarios.map((item, index) => (
                                        <li key={index}>
                                            <CheckCircle2 aria-hidden="true" />
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ) : null}

                        {guide.problems && guide.problems.length > 0 ? (
                            <section className="skill-guide-section">
                                <h2>解决的核心痛点</h2>
                                <div className="skill-guide-problems">
                                    {guide.problems.map((item, index) => (
                                        <div key={index} className="skill-guide-problem-card">
                                            <h3>{item.pain}</h3>
                                            <p>{item.solve}</p>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        ) : null}

                        {guide.steps && guide.steps.length > 0 ? (
                            <section className="skill-guide-section">
                                <h2>上手步骤</h2>
                                <ol className="skill-guide-steps">
                                    {guide.steps.map((step, index) => (
                                        <li key={index}>
                                            <span className="skill-guide-step-num">{String(index + 1).padStart(2, "0")}</span>
                                            <span>{step}</span>
                                        </li>
                                    ))}
                                </ol>
                            </section>
                        ) : null}

                        {guide.faq && guide.faq.length > 0 ? (
                            <section className="skill-guide-section">
                                <h2>常见问题</h2>
                                <div className="skill-guide-faq">
                                    {guide.faq.map((item, index) => (
                                        <details key={index}>
                                            <summary>
                                                <span>{item.q}</span>
                                                <Plus aria-hidden="true" />
                                            </summary>
                                            <p>{item.a}</p>
                                        </details>
                                    ))}
                                </div>
                            </section>
                        ) : null}

                        {relatedGuides.length > 0 ? (
                            <section className="skill-guide-section">
                                <h2>相关技能指南</h2>
                                <div className="skill-guide-related-grid">
                                    {relatedGuides.map((item) => (
                                        <Link key={item.slug} to={`/skills/guide/${encodeURIComponent(item.slug)}`} className="skill-guide-related-card">
                                            <img src={item.cover} alt="" loading="lazy" />
                                            <div className="skill-guide-related-card-body">
                                                <strong>{item.title}</strong>
                                                <span>阅读指南 →</span>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            </section>
                        ) : null}

                        <footer className="skill-guide-footer-cta">
                            <h2>准备好在 {brandName} 中实战了吗？</h2>
                            <p>点击下方按钮打开技能详情并一键加入技能库，在画布工作台中随时调用。</p>
                            <Link to={useTarget} className="skill-guide-cta">
                                <Sparkles aria-hidden="true" />
                                <span>立即使用此技能</span>
                            </Link>
                        </footer>
                    </article>
                )}
            </div>
        </WorkspacePage>
    );
}
