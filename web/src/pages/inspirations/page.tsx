import { App } from "antd";
import { useCallback } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";

import { declaredInspirationSources, type CreationInspiration } from "@/lib/inspirations/catalog";
import { fillablePrompt } from "@/lib/inspirations/resolve";
import { useUserStore } from "@/stores/use-user-store";
import { InspirationHall } from "./index";

export default function InspirationsPage() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const inspirationSourcesVisible = useUserStore((state) => state.features.inspirationSourcesVisible);

    const handleUse = useCallback(
        (item: CreationInspiration) => {
            const prompt = fillablePrompt(item);
            if (item.mode === "image") {
                navigate(`/toolbox/image?prompt=${encodeURIComponent(prompt)}`);
                return;
            }
            if (item.mode === "video") {
                navigate(`/toolbox/video?prompt=${encodeURIComponent(prompt)}`);
                return;
            }
            if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(prompt).catch(() => undefined);
            }
            message.success("已复制提示词，可直接在画布中使用");
            navigate("/canvas");
        },
        [message, navigate],
    );

    return (
        <main className="app-user-content app-workspace-scroll h-full overflow-y-auto px-6 py-6">
            <div className="inspirations-workspace-inner mx-auto w-full max-w-[1280px]">
                <InspirationHall onUse={handleUse} />
                {inspirationSourcesVisible ? (
                    <div className="inspirations-source-notice">
                        <details>
                            <summary>{t("create.page.sourcesSummary")}</summary>
                            {declaredInspirationSources().map((source) => (
                                <p key={source.name ?? source.label}>
                                    {source.notice}
                                    {source.repository ? (
                                        <>
                                            {" "}
                                            <a href={source.repository} target="_blank" rel="noreferrer">
                                                {source.name} · {source.license}
                                            </a>
                                        </>
                                    ) : null}
                                </p>
                            ))}
                        </details>
                    </div>
                ) : null}
            </div>
        </main>
    );
}
