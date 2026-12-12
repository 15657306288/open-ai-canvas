import { ArrowUpRight, ChevronRight, Gift, Megaphone, Rocket, TriangleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { bannerNoticeSurfaceCSS, normalizeBannerNoticeType, type BannerNoticeType } from "@/lib/announcements/banner-notice";
import { BANNER_TITLE_DEFAULT_FONT_SIZE, bannerTitleRunStyle, type BannerTitleRun } from "@/lib/announcements/banner-title";
import { BannerSideEffects } from "./banner-announcement-effects";
import "./banner-announcement.css";

const noticeIcons = {
    notice: Megaphone,
    activity: Gift,
    update: Rocket,
    warning: TriangleAlert,
} satisfies Record<BannerNoticeType, typeof Megaphone>;

export function bannerAnnouncementBarStyle(noticeType?: string | null) {
    return { backgroundColor: bannerNoticeSurfaceCSS(noticeType) };
}

export function BannerNoticeIcon({ type }: { type: BannerNoticeType }) {
    const Icon = noticeIcons[type];
    return <Icon aria-hidden="true" />;
}

type BannerAnnouncementBarProps = {
    noticeType?: string | null;
    title: string;
    runs?: BannerTitleRun[] | null;
    link?: string;
    previewLink?: string;
    animationKey: string | number;
    onDismiss?: () => void;
    rotation?: { index: number; total: number; onNext: () => void };
};

export function BannerAnnouncementBar({ noticeType, title, runs, link, previewLink, animationKey, onDismiss, rotation }: BannerAnnouncementBarProps) {
    const { t } = useTranslation();
    const type = normalizeBannerNoticeType(noticeType);
    const target = link || previewLink || "";
    const external = /^https?:\/\//i.test(target);
    const internal = /^\/(?![/\\])/.test(target) && !target.includes("\\");
    const clickable = Boolean(link && (external || internal));
    const content = (
        <span className="banner-announcement-content" key={animationKey}>
            <span className="banner-announcement-category">
                <span className="banner-announcement-icon">
                    <BannerNoticeIcon type={type} />
                </span>
                <span className="banner-announcement-label">{t(`account.layout.banner.types.${type}`)}</span>
            </span>
            <span className="banner-announcement-title" title={title}>
                <BannerAnnouncementTitle runs={runs} fallbackText={title} />
            </span>
            {external || internal ? (
                <span className="banner-announcement-details">
                    <span>{t("account.layout.banner.details")}</span>
                    {external ? <ArrowUpRight aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                </span>
            ) : null}
        </span>
    );

    return (
        <div
            className="banner-announcement"
            data-banner-type={type}
            data-banner-rotation={rotation ? "" : undefined}
            data-banner-preview={onDismiss ? undefined : ""}
            style={{ ...bannerAnnouncementBarStyle(type), fontSize: BANNER_TITLE_DEFAULT_FONT_SIZE }}
        >
            <div className="banner-announcement-inner">
                <BannerSideEffects key={`start:${animationKey}`} side="start" type={type} />
                <BannerSideEffects key={`end:${animationKey}`} side="end" type={type} />
                {clickable && link ? (
                    external ? (
                        <a className="banner-announcement-main" href={link} target="_blank" rel="noopener noreferrer">
                            {content}
                        </a>
                    ) : (
                        <Link className="banner-announcement-main" to={link}>
                            {content}
                        </Link>
                    )
                ) : (
                    <div className="banner-announcement-main">{content}</div>
                )}
                <div className="banner-announcement-actions">
                    {rotation ? (
                        <button type="button" className="banner-announcement-control banner-announcement-next" onClick={rotation.onNext} aria-label={t("account.layout.banner.next")} title={t("account.layout.banner.next")}>
                            <span aria-hidden="true">
                                {rotation.index} / {rotation.total}
                            </span>
                            <ChevronRight aria-hidden="true" />
                        </button>
                    ) : null}
                    {onDismiss ? (
                        <button type="button" className="banner-announcement-control" onClick={onDismiss} aria-label={t("account.layout.banner.dismiss")} title={t("common.close")}>
                            <X aria-hidden="true" />
                        </button>
                    ) : (
                        <span className="banner-announcement-control" aria-hidden="true">
                            <X />
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
}

function BannerAnnouncementTitle({ runs, fallbackText }: { runs?: BannerTitleRun[] | null; fallbackText: string }) {
    if (!runs?.length) return <>{fallbackText}</>;

    return runs.map((run, index) => (
        <span key={`${index}:${run.text}`} style={bannerTitleRunStyle(run)}>
            {run.text}
        </span>
    ));
}
