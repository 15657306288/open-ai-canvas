import { memo, useEffect, useState, type CSSProperties } from "react";
import { ArrowUp } from "lucide-react";

export function scrollPageTop() {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(".aivt-page-root")?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

export const BackToTop = memo(function BackToTop() {
    const [visible, setVisible] = useState(false);
    const [position, setPosition] = useState<CSSProperties>({ right: 20, bottom: 20 });

    useEffect(() => {
        const root = document.querySelector<HTMLElement>(".aivt-page-root");
        if (!root) return;

        const place = () => {
            const bar = document.querySelector<HTMLElement>(".aivt-mobile-bar");
            const barHeight = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().height : 0;
            setPosition({ right: 24, bottom: 24 + barHeight });
        };

        let shown = false;
        const onScroll = () => {
            const next = root.scrollTop > root.clientHeight * 1.4;
            if (next && !shown) place();
            shown = next;
            setVisible(next);
        };

        place();
        onScroll();
        root.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", place);
        return () => {
            root.removeEventListener("scroll", onScroll);
            window.removeEventListener("resize", place);
        };
    }, []);

    return (
        <button
            type="button"
            className={`aivt-to-top${visible ? " is-visible" : ""}`}
            style={position}
            onClick={scrollPageTop}
            aria-label="回到顶部"
            title="回到顶部"
            tabIndex={visible ? 0 : -1}
            aria-hidden={!visible}
        >
            <ArrowUp aria-hidden="true" />
        </button>
    );
});
