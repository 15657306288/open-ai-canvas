import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useSkillLibraryAccess } from "@/lib/skill-access";
import { preloadWorkspaceRoute } from "@/lib/workspace-route-modules";
import { useUserStore } from "@/stores/use-user-store";

type FeatureItem = {
    key: string;
    title: string;
    subtitle: string;
    image: string;
    video?: string;
    to: string;
    badge?: "New" | "Hot";
    tone?: "teal";
};

type PromoSlide = {
    key: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    image: string;
    to: string;
};

const SLIDE_INTERVAL = 5200;

/** 首页第二屏：左侧双行高主推轮播 + 右侧两行四列功能卡（支持横向滚动与悬停播放预览视频）。 */
export function HomeFeatureShowcase({ brandName, onOpen }: { brandName: string; onOpen: (to: string) => void }) {
    const user = useUserStore((state) => state.user);
    const features = useUserStore((state) => state.features);
    const canUseSkills = useSkillLibraryAccess();
    const reducedMotion = useReducedMotion();

    const isGuest = !user;
    const displayBrand = brandName.trim() || "小影";
    const ecommerceVisible = isGuest || features.ecommerceEnabled;
    const shortDramaVisible = features.shortDramaEnabled;
    const workbenchVisible = isGuest || features.imageWorkbenchEnabled || features.videoWorkbenchEnabled;
    const workbenchPath = features.videoWorkbenchEnabled && !features.imageWorkbenchEnabled ? "/toolbox/video" : "/toolbox/image";
    const skillsVisible = isGuest || canUseSkills;

    const slides = useMemo<PromoSlide[]>(() => {
        const list: PromoSlide[] = [];
        if (ecommerceVisible) {
            list.push({
                key: "ecommerce",
                eyebrow: displayBrand,
                title: "电商 Agent",
                subtitle: "上传商品，一键生成主图、详情页与多风格营销套图",
                image: "/login-showcase/ecommerce.webp",
                to: "/ecommerce",
            });
        }
        if (shortDramaVisible) {
            list.push({
                key: "short-drama",
                eyebrow: displayBrand,
                title: "短剧工作室",
                subtitle: "从故事大纲到角色分镜与动态成片全流程协作",
                image: "/short-drama-styles/period-live-action.jpg",
                to: "/projects",
            });
        }
        list.push({
            key: "ai-video-templates",
            eyebrow: displayBrand,
            title: "AI 视频模板",
            subtitle: "海量精选参考镜头，上传照片一键做同款",
            image: "/ai-video-templates/refvid/perfume-reveal.jpg",
            to: "/ai-video-templates",
        });
        return list;
    }, [displayBrand, ecommerceVisible, shortDramaVisible]);

    // CSS Grid 采用 grid-auto-flow: column（2 行），按列成对排布，桌面端首屏自然呈现 2 行 × 4 列。
    const cards = useMemo<FeatureItem[]>(() => {
        const list: FeatureItem[] = [];
        if (shortDramaVisible) {
            list.push({
                key: "short-drama",
                title: "短剧工作室",
                subtitle: "短剧全流程协作创作",
                image: "/short-drama-styles/cyberpunk-neon.jpg",
                to: "/projects",
                badge: "New",
                tone: "teal",
            });
        }
        list.push({
            key: "canvas",
            title: "自由画布",
            subtitle: "串联灵感，自由编排节点",
            image: "/login-showcase/canvas.webp",
            video: "/login-showcase/canvas.mp4",
            to: "/canvas",
            tone: "teal",
        });
        if (ecommerceVisible) {
            list.push({
                key: "ecommerce",
                title: "电商 Agent",
                subtitle: "商品主图与详情页成套",
                image: "/login-showcase/ecommerce.webp",
                video: "/login-showcase/ecommerce.mp4",
                to: "/ecommerce",
                badge: "Hot",
            });
        }
        list.push({
            key: "inspirations",
            title: "灵感广场",
            subtitle: "每日精选提示词与创意",
            image: "/login-showcase/product.webp",
            video: "/login-showcase/product.mp4",
            to: "/inspirations",
        });
        list.push({
            key: "ai-video-templates",
            title: "AI 视频模板",
            subtitle: "精选参考镜头一键同款",
            image: "/ai-video-templates/refvid/perfume-reveal.jpg",
            video: "/ai-video-templates/refvid/perfume-reveal.mp4",
            to: "/ai-video-templates",
        });
        if (workbenchVisible) {
            list.push({
                key: "toolbox",
                title: "图像 / 视频工具箱",
                subtitle: "抠图、超分与影像精修",
                image: "/toolbox/image-remove-background.webp",
                to: workbenchPath,
            });
        }
        if (skillsVisible) {
            list.push({
                key: "skills",
                title: "技能库",
                subtitle: "导演级提示词与专业能力",
                image: "/login-showcase/inspiration.webp",
                video: "/login-showcase/inspiration.mp4",
                to: "/skills",
            });
        }
        list.push({
            key: "assets",
            title: "资产库",
            subtitle: "素材、角色与主体统一管理",
            image: "/login-showcase/video.webp",
            video: "/login-showcase/video.mp4",
            to: "/assets",
        });
        return list;
    }, [ecommerceVisible, shortDramaVisible, skillsVisible, workbenchPath, workbenchVisible]);

    const [slide, setSlide] = useState(0);
    const [paused, setPaused] = useState(false);

    useEffect(() => {
        if (paused || reducedMotion || slides.length < 2) return;
        const timer = window.setInterval(() => {
            setSlide((current) => (current + 1) % slides.length);
        }, SLIDE_INTERVAL);
        return () => window.clearInterval(timer);
    }, [paused, reducedMotion, slides.length]);

    const activeIndex = slide % slides.length;
    const active = slides[activeIndex];

    const trackRef = useRef<HTMLDivElement>(null);
    const [scrollState, setScrollState] = useState({ left: false, right: false });

    const updateScroll = useCallback(() => {
        const element = trackRef.current;
        if (!element) return;
        setScrollState({
            left: element.scrollLeft > 4,
            right: element.scrollLeft + element.clientWidth < element.scrollWidth - 4,
        });
    }, []);

    useEffect(() => {
        updateScroll();
        window.addEventListener("resize", updateScroll);
        return () => window.removeEventListener("resize", updateScroll);
    }, [updateScroll, cards.length]);

    const scrollTrack = (direction: -1 | 1) => {
        trackRef.current?.scrollBy({
            left: direction * (trackRef.current.clientWidth * 0.8),
            behavior: reducedMotion ? "auto" : "smooth",
        });
    };

    return (
        <section className="yc-home-feature-showcase" aria-label="核心创作功能">
            <div className="yc-home-banner" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
                <AnimatePresence initial={false} mode="popLayout">
                    <motion.button
                        key={active.key}
                        type="button"
                        className="yc-home-banner-slide"
                        aria-label={`${active.eyebrow} · ${active.title}`}
                        onClick={() => onOpen(active.to)}
                        onPointerEnter={() => preloadWorkspaceRoute(active.to)}
                        onFocus={() => preloadWorkspaceRoute(active.to)}
                        initial={reducedMotion ? false : { opacity: 0, scale: 1.04 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                    >
                        <img src={active.image} alt="" className="yc-home-banner-image" />
                        <span className="yc-home-banner-shade" aria-hidden="true" />
                        <span className="yc-home-banner-copy">
                            <small>{active.eyebrow}</small>
                            <strong>{active.title}</strong>
                            <span>{active.subtitle}</span>
                        </span>
                    </motion.button>
                </AnimatePresence>
                {slides.length > 1 ? (
                    <div className="yc-home-banner-dots" role="tablist" aria-label="切换推荐专题">
                        {slides.map((item, index) => (
                            <button
                                key={item.key}
                                type="button"
                                role="tab"
                                aria-selected={index === activeIndex}
                                aria-label={`${item.eyebrow} · ${item.title}`}
                                className={index === activeIndex ? "is-active" : undefined}
                                onClick={() => setSlide(index)}
                            >
                                {index === activeIndex && !paused && !reducedMotion ? (
                                    <motion.i
                                        key={`${item.key}-${activeIndex}`}
                                        initial={{ scaleX: 0 }}
                                        animate={{ scaleX: 1 }}
                                        transition={{ duration: SLIDE_INTERVAL / 1000, ease: "linear" }}
                                    />
                                ) : null}
                            </button>
                        ))}
                    </div>
                ) : null}
            </div>

            <div className="yc-home-feature-rail">
                {scrollState.left ? (
                    <button type="button" className="yc-home-rail-arrow is-left" aria-label="向左查看更多功能" onClick={() => scrollTrack(-1)}>
                        <ChevronLeft aria-hidden="true" />
                    </button>
                ) : null}
                <div ref={trackRef} className="yc-home-feature-track" onScroll={updateScroll}>
                    {cards.map((card, index) => (
                        <FeatureCard key={card.key} card={card} index={index} onOpen={onOpen} />
                    ))}
                </div>
                {scrollState.right ? (
                    <button type="button" className="yc-home-rail-arrow is-right" aria-label="向右查看更多功能" onClick={() => scrollTrack(1)}>
                        <ChevronRight aria-hidden="true" />
                    </button>
                ) : null}
            </div>
        </section>
    );
}

function FeatureCard({ card, index, onOpen }: { card: FeatureItem; index: number; onOpen: (to: string) => void }) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const reducedMotion = useReducedMotion();

    const startPreview = () => {
        preloadWorkspaceRoute(card.to);
        if (videoRef.current && !reducedMotion) {
            void videoRef.current.play().catch(() => undefined);
        }
    };

    const stopPreview = () => {
        if (videoRef.current) {
            videoRef.current.pause();
            try {
                videoRef.current.currentTime = 0;
            } catch {
                // ignore seek before ready
            }
        }
    };

    return (
        <motion.button
            type="button"
            className={`yc-home-feature-card${card.tone ? ` is-${card.tone}` : ""}`}
            onClick={() => onOpen(card.to)}
            onMouseEnter={startPreview}
            onMouseLeave={stopPreview}
            onFocus={startPreview}
            onBlur={stopPreview}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-32px" }}
            transition={{ delay: reducedMotion ? 0 : Math.min(index, 7) * 0.035, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
            {card.badge ? <em className={`yc-home-feature-badge is-${card.badge.toLowerCase()}`}>{card.badge}</em> : null}
            <span className="yc-home-feature-thumb">
                <img src={card.image} alt="" loading="lazy" decoding="async" />
                {card.video ? <video ref={videoRef} src={card.video} muted loop playsInline preload="none" /> : null}
            </span>
            <span className="yc-home-feature-copy">
                <strong>{card.title}</strong>
                <small>{card.subtitle}</small>
            </span>
        </motion.button>
    );
}
