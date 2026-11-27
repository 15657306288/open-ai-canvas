import { LayoutGroup, motion, useReducedMotion } from "motion/react";

export type HomeSurface = "generate" | "canvas";

const SURFACES: readonly { value: HomeSurface; label: string }[] = [
    { value: "generate", label: "生成" },
    { value: "canvas", label: "画布" },
];

/** 首页「生成 / 画布」切换胶囊：通过共享 layoutId 在两个选项之间弹性滑动。 */
export function HomeSurfaceSwitch({ value, onChange }: { value: HomeSurface; onChange: (value: HomeSurface) => void }) {
    const reducedMotion = useReducedMotion();
    return (
        <LayoutGroup id="yc-home-surface-switch">
            <div className="yc-home-surface-switch" role="tablist" aria-label="切换首页创作视图">
                {SURFACES.map((item) => {
                    const active = item.value === value;
                    return (
                        <button
                            key={item.value}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            className={active ? "is-active" : undefined}
                            onClick={() => onChange(item.value)}
                        >
                            {active ? (
                                <motion.span
                                    layoutId="yc-home-surface-pill"
                                    className="yc-home-surface-pill"
                                    transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34, mass: 0.8 }}
                                    aria-hidden="true"
                                />
                            ) : null}
                            <span className="yc-home-surface-label">{item.label}</span>
                        </button>
                    );
                })}
            </div>
        </LayoutGroup>
    );
}

/** 首屏顶部柔光与点阵背景：向下渐隐，明暗主题自适应，不拦截交互。 */
export function HomeAmbientBackdrop() {
    return (
        <div className="yc-home-ambient" aria-hidden="true">
            <span className="yc-home-ambient-glow" />
            <span className="yc-home-ambient-grid" />
        </div>
    );
}
