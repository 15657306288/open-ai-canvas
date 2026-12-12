import { useEffect, useRef, useState } from "react";
import { Coins, Ellipsis, PanelLeftClose, PanelLeftOpen, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { currentLocale } from "@/i18n";

import { TopbarFeedbackButton } from "@/components/feedback/topbar-feedback-button";
import { SystemAnnouncementCenter } from "@/components/layout/system-announcement-center";
import { WorkspaceAccountMenu } from "@/components/layout/workspace-account-menu";
import { WorkspaceCreditPopover } from "@/components/layout/workspace-credit-popover";
import { useThemePack } from "@/themes/use-theme-pack";
import { WorkspaceTopBarExtensionSlot } from "@/components/layout/workspace-top-bar-extension";
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { LanguageMenu } from "@/components/layout/language-menu";
import { useThemeStore } from "@/stores/use-theme-store";
import { useUserStore } from "@/stores/use-user-store";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { useWalletBalance } from "@/hooks/use-wallet-balance";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSpaceCreditOverview } from "@/hooks/use-space-credit-overview";
import { openWorkspaceWallet } from "@/lib/workspace-wallet";
import { workspacePageTitleKey } from "@/lib/workspace-page-title";
import { teamCredits, teamIdFromPath } from "@/lib/team-query-keys";
import { openTeamInvitations, TeamInvitationTrigger } from "./team-invitation-center";
import { openSpaceDirectory } from "./team-space-directory";

// 页面标题文案键，按路由首段查找。
const PAGE_TITLE_KEYS: Record<string, string> = {
    home: "nav.pageTitles.home",
    create: "nav.pageTitles.home",
    ecommerce: "nav.sidebar.ecommerce",
    projects: "nav.sidebar.projects",
    canvas: "nav.pageTitles.canvas",
    tasks: "nav.pageTitles.tasks",
    assets: "nav.pageTitles.assets",
    skills: "nav.pageTitles.skills",
    plugins: "nav.pageTitles.plugins",
    settings: "nav.pageTitles.settings",
};

const TOOLBOX_TITLE_KEYS: Record<string, string> = {
    image: "nav.pageTitles.studioImage",
    video: "nav.pageTitles.studioVideo",
};

export function WorkspaceTopBar({ sidebarOpen, onToggleSidebar, floating = false, leading }: { sidebarOpen: boolean; onToggleSidebar: () => void; floating?: boolean; leading?: ReactNode }) {
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const { t } = useTranslation();
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const user = useUserStore((state) => state.user);
    const creditsEnabled = useUserStore((state) => state.features.creditsEnabled);
    const teamsEnabled = useUserStore((state) => state.features.teamsEnabled);
    const BalanceMark = useThemePack()?.creditMark ?? Coins;
    const { pathname } = useLocation();
    const teamId = teamIdFromPath(pathname);
    const { availableMicrocredits } = useWalletBalance(user?.id, creditsEnabled && !teamsEnabled);
    const overview = useSpaceCreditOverview();
    const data = overview.isError ? undefined : overview.data;
    const scopedCredit = data?.spaces.find((space) => space.teamId === teamId);
    const spaceCredit = teamId ? scopedCredit : data?.personal;
    const spaceBalance = spaceCredit ? teamCredits(spaceCredit.availableMicrocredits, 2) : "—";
    const spaceTitle = teamId ? "本空间积分" : "个人积分";
    const teamTotal =
        !teamId && data?.spaces.length
            ? `团队 ${teamCredits(
                  data.spaces.reduce((sum, space) => sum + space.availableMicrocredits, 0),
                  2,
              )}`
            : "";
    const spaceLabel = [spaceTitle, spaceBalance, teamTotal].filter(Boolean).join(" ") + "，查看各空间额度";
    const sectionKey = workspacePageTitleKey(pathname);
    const pageTitle = teamId ? scopedCredit?.name || "团队空间" : pathname === "/teams" ? "公司与团队" : sectionKey ? t(sectionKey) : brandName;
    const balance = availableMicrocredits === null ? "--" : (availableMicrocredits / 1_000_000).toLocaleString(currentLocale(), { maximumFractionDigits: 2 });
    const compact = useMediaQuery("(max-width: 640px)");
    const [utilitiesOpen, setUtilitiesOpen] = useState(false);
    const utilityRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        setUtilitiesOpen(false);
    }, [pathname, compact]);
    useEffect(() => {
        if (!utilitiesOpen) return;
        const closeOutside = (event: PointerEvent) => {
            if (!utilityRef.current?.contains(event.target as Node)) setUtilitiesOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            setUtilitiesOpen(false);
            utilityRef.current?.querySelector<HTMLButtonElement>("[aria-expanded]")?.focus();
        };
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [utilitiesOpen]);
    const utilities = (
        <div id="workspace-topbar-utilities" hidden={compact && !utilitiesOpen} className={compact ? "workspace-mobile-utilities" : "app-workspace-topbar-utilities"}>
            {creditsEnabled && user ? (
                <button type="button" className="app-workspace-topbar-credit-market" onClick={() => openWorkspaceWallet()}>
                    {t("shell.creditMarket")}
                </button>
            ) : null}
            <LanguageMenu />
            {user ? <TopbarFeedbackButton /> : null}
            {user && teamsEnabled ? <TeamInvitationTrigger userId={user.id} /> : null}
            {user ? <SystemAnnouncementCenter userId={user.id} className="app-workspace-topbar-icon-button" autoOpen listenForOpenRequests /> : null}
            <AnimatedThemeToggler className="app-workspace-topbar-icon-button" theme={theme} onThemeChange={setTheme} aria-label={t("shell.toggleTheme")} />
        </div>
    );

    return (
        <header className={floating ? "app-workspace-topbar sp-canvas-accountbar" : "app-workspace-topbar"} data-canvas-no-zoom={floating || undefined}>
            {!floating ? (
                <button type="button" className="app-workspace-mobile-menu app-workspace-topbar-icon-button" aria-label={sidebarOpen ? t("shell.collapseSidebar") : t("shell.expandSidebar")} onClick={onToggleSidebar}>
                    {sidebarOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
                </button>
            ) : null}
            {!floating && leading ? leading : null}
            {/* 左上角不再显示「品牌 / 页面」面包屑，只保留占位让右侧按钮靠右。 */}
            {!floating ? (
                <>
                    <span className="app-workspace-topbar-breadcrumb" aria-hidden="true" data-page={pageTitle} />
                    <WorkspaceTopBarExtensionSlot />
                </>
            ) : null}
            <div className="app-workspace-topbar-actions">
                {creditsEnabled && user && !compact ? (
                    <>
                        <button type="button" className="app-workspace-topbar-credit-market" onClick={() => openWorkspaceWallet()}>
                            {t("shell.creditMarket")}
                        </button>
                        {teamsEnabled ? (
                            <button type="button" className="app-workspace-topbar-credit-pill space-credit-pill" aria-haspopup="dialog" aria-label={spaceLabel} title={spaceLabel} onClick={openSpaceDirectory}>
                                <BalanceMark aria-hidden />
                                <span>{spaceTitle}</span>
                                <strong>{spaceBalance}</strong>
                                {teamTotal && <small>{teamTotal}</small>}
                            </button>
                        ) : (
                            <WorkspaceCreditPopover userId={user.id} availableMicrocredits={availableMicrocredits} />
                        )}
                    </>
                ) : null}
                {compact ? (
                    <div className="workspace-mobile-utilities-trigger" ref={utilityRef}>
                        <button type="button" className="app-workspace-topbar-icon-button" aria-label="更多操作" aria-expanded={utilitiesOpen} aria-controls="workspace-topbar-utilities" onClick={() => setUtilitiesOpen((value) => !value)}>
                            <Ellipsis />
                        </button>
                        {utilities}
                    </div>
                ) : (
                    <>
                        {user ? <SystemAnnouncementCenter userId={user.id} className="app-workspace-topbar-icon-button" autoOpen listenForOpenRequests /> : null}
                        {user && teamsEnabled ? (
                            <button type="button" className="app-workspace-topbar-icon-button" aria-label="团队邀请" title="团队邀请" onClick={openTeamInvitations}>
                                <UserPlus />
                            </button>
                        ) : null}
                        <LanguageMenu />
                        {user ? <TopbarFeedbackButton /> : null}
                        <AnimatedThemeToggler className="app-workspace-topbar-icon-button" theme={theme} onThemeChange={setTheme} aria-label={t("shell.toggleTheme")} />
                    </>
                )}
                {/* 头像与账户菜单统一放在右上角；未登录时显示登录按钮。 */}
                <WorkspaceAccountMenu />
            </div>
        </header>
    );
}
