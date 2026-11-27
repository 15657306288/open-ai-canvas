import { memo, useId, useMemo, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, ImagePlus, Music2, Sparkles, UserRound, Play } from "lucide-react";
import type { AIVideoTemplateCard, AIVideoTemplateContent, TemplateContentSection } from "@/types/ai-video-template";
import { TemplateCard } from "./template-card";
import { isCompetitorUrl } from "../utils";
import { FaqBlock } from "./footer-qa";

type ArticleSectionProps = {
    content?: AIVideoTemplateContent;
    name: string;
    clipCoverUrl: string;
    photoUrl?: string;
    resultUrl?: string | null;
    related: AIVideoTemplateCard[];
    currentSlug: string;
    ctaLabel: string;
    onMake: () => void;
    onTop: () => void;
};

const STANDARD_IDS = new Set(["what", "origin", "why", "song", "variants", "also-called", "how", "tips"]);

function paragraphs(text?: string) {
    return (text || "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
}

function splitPoint(point: string): { title?: string; body: string } {
    const match = /^(.{1,64}?)(?:: |：)\s*(.+)$/s.exec(point);
    return match ? { title: match[1], body: match[2] } : { body: point };
}

function Prose({ text, className }: { text?: string; className?: string }) {
    return (
        <>
            {paragraphs(text).map((p, index) => (
                <p key={index} className={className}>
                    {p}
                </p>
            ))}
        </>
    );
}

export const ArticleSection = memo(function ArticleSection({
    content,
    name,
    clipCoverUrl,
    photoUrl,
    resultUrl,
    related,
    currentSlug,
    ctaLabel,
    onMake,
    onTop,
}: ArticleSectionProps) {
    const [readMore, setReadMore] = useState(false);
    const moreId = useId();

    const sections = useMemo(() => {
        const map = new Map<string, TemplateContentSection>();
        for (const section of content?.sections || []) {
            if (section?.id) map.set(section.id, section);
        }
        return map;
    }, [content?.sections]);

    const what = sections.get("what");
    const how = sections.get("how");
    const tips = sections.get("tips");
    const extras = [
        sections.get("origin"),
        sections.get("why"),
        sections.get("song"),
        sections.get("variants") || sections.get("also-called"),
        ...(content?.sections || []).filter((section) => section?.id && !STANDARD_IDS.has(section.id)),
    ].filter((section): section is TemplateContentSection => Boolean(section && section.question && (section.answer || section.points?.length)));

    const timeline = (content?.timeline || [])
        .filter((node) => node.date && node.label)
        .map((node) => (isCompetitorUrl(node.sourceUrl) ? { ...node, sourceUrl: undefined } : node));
    const rawPost = content?.originalPost;
    const post = rawPost && isCompetitorUrl(rawPost.url) ? { ...rawPost, url: undefined } : rawPost;
    const hasPost = Boolean(post && (post.creator || post.url || post.sound));
    const faq = content?.faq?.length ? content.faq : content?.qa || [];
    const sources = (content?.sources || []).filter((source) => source.url && source.title && !isCompetitorUrl(source.url));
    const relatedItems = related.filter((item) => item.slug !== currentSlug).slice(0, 4);

    return (
        <div className="aivt-article">
            {/* 1. 三步制作流程 */}
            <section className="aivt-block" aria-labelledby="aivt-how-title">
                <h2 id="aivt-how-title" className="aivt-serif aivt-h2 aivt-how-title">
                    {how?.question || `如何制作你的「${name}」同款视频`}
                </h2>
                {how?.answer && <Prose text={how.answer} className="aivt-body aivt-how-lede" />}
                <ol className="aivt-steps" data-aivt-hscroll>
                    <li className="aivt-step is-photo">
                        <span className="aivt-step-media">
                            {photoUrl ? (
                                <img src={photoUrl} alt="" />
                            ) : (
                                <span className="aivt-step-empty">
                                    <ImagePlus aria-hidden="true" />
                                    <UserRound aria-hidden="true" />
                                </span>
                            )}
                            <span className="aivt-chip is-dark">你的照片</span>
                        </span>
                        <StepText n={1} title="上传清晰的主体照片" body="光线均匀、主体完整居中，商品露出包装细节或人物正面清晰。" />
                    </li>
                    <li className="aivt-step">
                        <span className="aivt-step-media">
                            <img src={clipCoverUrl} alt="" loading="lazy" />
                            <span className="aivt-chip is-dark">参考原片</span>
                        </span>
                        <StepText n={2} title="选定片段与生成模式" body="复用参考原片的运镜调度与剪辑节奏，按需补充光影或场景指令。" />
                    </li>
                    <li className="aivt-step">
                        <span className="aivt-step-media">
                            {resultUrl ? (
                                <video src={resultUrl} muted loop playsInline autoPlay />
                            ) : (
                                <span className="aivt-step-empty">
                                    <Sparkles aria-hidden="true" />
                                    <Play aria-hidden="true" />
                                </span>
                            )}
                            <span className="aivt-chip is-dark">生成成片</span>
                        </span>
                        <StepText n={3} title="下载或一键存入资产库" body="生成完成后可并排对比原片与成片，直接下载 MP4 或在画布继续精修。" />
                    </li>
                </ol>
                <dl className="aivt-keeps">
                    <div>
                        <dt>保留不变</dt>
                        <dd>
                            {["镜头调度", "动作节奏", "构图氛围", "剪辑韵律"].map((label) => (
                                <span key={label} className="aivt-check-chip">
                                    <Check aria-hidden="true" />
                                    {label}
                                </span>
                            ))}
                        </dd>
                    </div>
                    <div>
                        <dt>由你定制</dt>
                        <dd>
                            {["专属主体出镜", "外观细节与材质", "可选场景氛围"].map((label) => (
                                <span key={label} className="aivt-check-chip is-change">
                                    <Sparkles aria-hidden="true" />
                                    {label}
                                </span>
                            ))}
                        </dd>
                    </div>
                </dl>
            </section>

            {/* 2. 模板介绍与展开延伸 */}
            {what && (
                <section className="aivt-split" aria-labelledby="aivt-what-title">
                    <div className="aivt-split-aside">
                        <h2 id="aivt-what-title" className="aivt-serif aivt-h2">
                            {what.question}
                        </h2>
                    </div>
                    <div className="aivt-split-main">
                        <Prose text={what.answer} className="aivt-body" />
                        {extras.length > 0 && (
                            <>
                                <div id={moreId} className={`aivt-readmore${readMore ? " is-open" : ""}`}>
                                    {extras.map((section) => (
                                        <div key={section.id} className="aivt-readmore-part" id={`aivt-${section.id}`}>
                                            <h3 className="aivt-h3">{section.question}</h3>
                                            <Prose text={section.answer} className="aivt-body" />
                                            {section.points && section.points.length > 0 && (
                                                <ul className="aivt-points">
                                                    {section.points.map((point, index) => {
                                                        const { title, body } = splitPoint(point);
                                                        return (
                                                            <li key={index}>
                                                                {title && <strong>{title}：</strong>}
                                                                {body}
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                        </div>
                                    ))}
                                </div>
                                <button type="button" className="aivt-link-btn" aria-expanded={readMore} aria-controls={moreId} onClick={() => setReadMore((value) => !value)}>
                                    <span>{readMore ? "收起内容" : "展开阅读更多"}</span>
                                    <ChevronDown aria-hidden="true" className={readMore ? "is-flipped" : undefined} />
                                </button>
                            </>
                        )}
                    </div>
                </section>
            )}

            {/* 3. 来源与时间线 */}
            {(hasPost || timeline.length > 0) && (
                <section className="aivt-split" aria-labelledby="aivt-origin-title">
                    <div className="aivt-split-aside">
                        <p className="aivt-eyebrow">背景脉络</p>
                        <h2 id="aivt-origin-title" className="aivt-serif aivt-h2">
                            创作渊源与参考时间线
                        </h2>
                    </div>
                    <div className="aivt-split-main">
                        {hasPost && post && (
                            <div className="aivt-glass aivt-post">
                                <div className="aivt-post-head">
                                    <span className="aivt-post-avatar" aria-hidden="true">
                                        {(post.creator || "?").replace(/^@/, "").slice(0, 1).toUpperCase()}
                                    </span>
                                    <span className="aivt-post-who">
                                        <span className="aivt-post-label">参考原作</span>
                                        <strong>{post.creator}</strong>
                                        <span className="aivt-post-meta">{[post.platform, post.date ? `发布于 ${post.date}` : ""].filter(Boolean).join(" · ")}</span>
                                    </span>
                                    {post.url && (
                                        <a className="aivt-btn-quiet" href={post.url} target="_blank" rel="noopener noreferrer nofollow">
                                            <span>查看原作</span>
                                            <ArrowUpRight aria-hidden="true" />
                                        </a>
                                    )}
                                </div>
                                {post.sound && (
                                    <p className="aivt-post-sound">
                                        <Music2 aria-hidden="true" />
                                        {post.soundUrl ? (
                                            <a href={post.soundUrl} target="_blank" rel="noopener noreferrer nofollow">
                                                {post.sound}
                                            </a>
                                        ) : (
                                            <span>{post.sound}</span>
                                        )}
                                    </p>
                                )}
                            </div>
                        )}
                        {timeline.length > 0 && (
                            <ol className="aivt-timeline">
                                {timeline.map((node, index) => (
                                    <li key={index}>
                                        <time className="aivt-timeline-date">{node.date}</time>
                                        <div>
                                            <h3 className="aivt-h4">{node.label}</h3>
                                            {node.detail && <p className="aivt-body is-small">{node.detail}</p>}
                                            {node.sourceUrl && (
                                                <a className="aivt-source-link" href={node.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                                                    来源
                                                    <ArrowUpRight aria-hidden="true" />
                                                </a>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>
                </section>
            )}

            {/* 4. 拍摄/选图建议 */}
            {tips && (tips.points?.length || tips.answer) && (
                <section className="aivt-block" aria-labelledby="aivt-tips-title">
                    <p className="aivt-eyebrow">选图建议</p>
                    <h2 id="aivt-tips-title" className="aivt-serif aivt-h2">
                        {tips.question}
                    </h2>
                    {tips.answer && <Prose text={tips.answer} className="aivt-body aivt-how-lede" />}
                    {tips.points && tips.points.length > 0 && (
                        <ul className="aivt-tips">
                            {tips.points.map((point, index) => {
                                const { title, body } = splitPoint(point);
                                return (
                                    <li key={index}>
                                        {title && <h3 className="aivt-h4">{title}</h3>}
                                        <p className="aivt-body is-small">{body}</p>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            )}

            {/* 5. FAQ */}
            <FaqBlock faq={faq} id="aivt-template-faq" />

            {/* 参考来源 */}
            {sources.length > 0 && (
                <section className="aivt-split aivt-sources" aria-labelledby="aivt-sources-title">
                    <div className="aivt-split-aside">
                        <h2 id="aivt-sources-title" className="aivt-eyebrow">
                            参考来源
                        </h2>
                    </div>
                    <ol className="aivt-sources-list">
                        {sources.map((source, index) => (
                            <li key={index}>
                                <a href={source.url} target="_blank" rel="noopener noreferrer nofollow">
                                    <span>{source.title}</span>
                                    <span className="aivt-sources-host">
                                        {(() => {
                                            try {
                                                return new URL(source.url).hostname.replace(/^www\./, "");
                                            } catch {
                                                return "";
                                            }
                                        })()}
                                    </span>
                                    <ArrowUpRight aria-hidden="true" />
                                </a>
                            </li>
                        ))}
                    </ol>
                </section>
            )}

            {/* 6. 同类推荐 */}
            {relatedItems.length > 0 && (
                <section className="aivt-block" aria-labelledby="aivt-related-title">
                    <h2 id="aivt-related-title" className="aivt-serif aivt-h2">
                        同款模板推荐
                    </h2>
                    <div className="aivt-grid is-related">
                        {relatedItems.map((item) => (
                            <TemplateCard key={item.slug} template={item} />
                        ))}
                    </div>
                </section>
            )}

            {/* 底部收尾行动卡 */}
            <section className="aivt-closing" aria-labelledby="aivt-closing-title">
                <h2 id="aivt-closing-title" className="aivt-serif aivt-h2">
                    制作你的「{name}」同款视频
                </h2>
                <p className="aivt-lede">上传一张清晰照片，即可一键复用同款运镜与镜头质感。</p>
                <button type="button" className="aivt-primary aivt-closing-cta" onClick={onMake}>
                    {ctaLabel}
                </button>
                <button type="button" className="aivt-link-btn aivt-closing-top" onClick={onTop}>
                    回到顶部
                </button>
            </section>
        </div>
    );
});

function StepText({ n, title, body }: { n: number; title: string; body: string }) {
    return (
        <span className="aivt-step-text">
            <span className="aivt-step-num aivt-serif">{String(n).padStart(2, "0")}</span>
            <span>
                <strong>{title}</strong>
                <span>{body}</span>
            </span>
        </span>
    );
}
