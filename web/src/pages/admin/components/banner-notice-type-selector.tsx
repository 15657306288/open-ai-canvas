import { Check } from "lucide-react";

import { BannerNoticeIcon, bannerAnnouncementBarStyle } from "@/components/layout/banner-announcement-content";
import { BANNER_NOTICE_TYPES, normalizeBannerNoticeType, type BannerNoticeType } from "@/lib/announcements/banner-notice";

/**
 * 类型选择复用前台的图标和颜色。
 */
export function BannerNoticeTypeSelector({ value, onChange }: { value: string; onChange: (type: BannerNoticeType) => void }) {
    const active = normalizeBannerNoticeType(value);

    return (
        <div className="admin-banner-type-grid" role="radiogroup" aria-label="通知类型">
            {BANNER_NOTICE_TYPES.map((type, index) => {
                const selected = active === type.key;
                return (
                    <button
                        key={type.key}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={selected ? 0 : -1}
                        data-banner-type={type.key}
                        className={`admin-banner-type-card${selected ? " is-active" : ""}`}
                        onClick={() => onChange(type.key)}
                        onKeyDown={(event) => {
                            const previous = event.key === "ArrowLeft" || event.key === "ArrowUp";
                            const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
                            if (!previous && !forward) return;
                            event.preventDefault();
                            const next = (index + (previous ? -1 : 1) + BANNER_NOTICE_TYPES.length) % BANNER_NOTICE_TYPES.length;
                            onChange(BANNER_NOTICE_TYPES[next].key);
                            event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
                        }}
                    >
                        <span className="admin-banner-type-card-name">
                            <span className="admin-banner-type-icon" style={bannerAnnouncementBarStyle(type.key)}>
                                <BannerNoticeIcon type={type.key} />
                            </span>
                            {type.label}
                            {selected ? <Check className="admin-banner-type-card-check size-3.5" aria-hidden="true" /> : null}
                        </span>
                        <span className="admin-banner-type-card-hint">{type.hint}</span>
                    </button>
                );
            })}
        </div>
    );
}
