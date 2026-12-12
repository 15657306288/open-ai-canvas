import type { CSSProperties } from "react";

import type { BannerNoticeType } from "@/lib/announcements/banner-notice";
import "./banner-announcement-effects.css";

const rays = [
    [-172, 46, "gold"],
    [-145, 34, "rose"],
    [-118, 35, "ice"],
    [-91, 29, "gold"],
    [-68, 34, "lilac"],
    [-40, 47, "rose"],
    [-17, 58, "gold"],
    [9, 48, "ice"],
    [30, 45, "lilac"],
    [57, 35, "gold"],
    [83, 30, "rose"],
    [115, 33, "ice"],
    [150, 42, "gold"],
] as const;

function BannerFirework({ small = false }: { small?: boolean }) {
    return (
        <span className="banner-effect-firework" data-small={small ? "" : undefined}>
            <span className="banner-effect-core" />
            {rays.map(([angle, distance, tone], index) =>
                small && index % 2 ? null : <span key={angle} className="banner-effect-ray" data-tone={tone} style={{ "--ray-angle": `${angle}deg`, "--ray-distance": `${distance}px`, "--ray-delay": `${(index % 4) * 33}ms` } as CSSProperties} />,
            )}
        </span>
    );
}

export function BannerSideEffects({ side, type }: { side: "start" | "end"; type: BannerNoticeType }) {
    return (
        <span className="banner-side-effects" data-side={side} aria-hidden="true">
            <span className="banner-effect-lines">
                <i />
                <i />
                <i />
                <i />
            </span>
            {type === "activity" ? (
                <>
                    <BannerFirework />
                    <BannerFirework small />
                </>
            ) : null}
            {type === "notice" ? <BannerFirework small /> : null}
        </span>
    );
}
