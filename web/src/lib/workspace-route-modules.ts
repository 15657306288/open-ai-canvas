import { preloadableLazy } from "@/lib/preloadable-lazy";
import { preloadShopPage } from "@/pages/shop/shop-preload";

// 用户端页面统一在这里声明：路由渲染和导航意图预取用同一个组件实例，
// 预取完成后切换页面同步渲染，不再闪出加载提示。
export const workspaceRoutePages = {
    assets: preloadableLazy(() => import("@/pages/assets")),
    canvas: preloadableLazy(() => import("@/pages/canvas")),
    canvasProject: preloadableLazy(() => import("@/pages/canvas/project")),
    inspirations: preloadableLazy(() => import("@/pages/inspirations/page")),
    ecommerce: preloadableLazy(() => import("@/pages/ecommerce")),
    shop: preloadableLazy(() => import("@/pages/shop")),
    imageWorkbench: preloadableLazy(() => import("@/pages/workbench/image-workbench-route")),
    videoWorkbench: preloadableLazy(() => import("@/pages/workbench/video-workbench-page")),
    skills: preloadableLazy(() => import("@/pages/skills")),
    skillWorkbench: preloadableLazy(() => import("@/pages/skills/skill-workbench-route")),
    plugins: preloadableLazy(() => import("@/pages/plugins")),
    eagleLibrary: preloadableLazy(() => import("@/pages/plugins/eagle")),
    tasks: preloadableLazy(() => import("@/pages/tasks")),
    settings: preloadableLazy(() => import("@/pages/settings")),
    referral: preloadableLazy(() => import("@/pages/referral")),
};

/** 用户工作区外壳（导航、顶栏）。路由与启动预取共用同一实例，预取完成后渲染不再挂起。 */
export const workspaceLayout = preloadableLazy(() => import("@/layouts/user-layout"));

export const loadCanvasProjectPage = workspaceRoutePages.canvasProject.preload;

const workspaceRouteSlugs: Record<string, keyof typeof workspaceRoutePages> = {
    inspirations: "inspirations",
    canvas: "canvas",
    assets: "assets",
    tasks: "tasks",
    skills: "skills",
    plugins: "plugins",
    settings: "settings",
    referral: "referral",
    ecommerce: "ecommerce",
};

function warm(key: keyof typeof workspaceRoutePages) {
    // 预取失败不打断交互；真正打开页面时会重新拉取并交给路由错误页。
    void workspaceRoutePages[key].preload().catch(() => undefined);
}

function routeSegments(pathnameOrSlug: string) {
    return pathnameOrSlug.split(/[?#]/, 1)[0].split("/").filter(Boolean);
}

/** 返回是否识别为用户工作区页面。 */
export function preloadWorkspaceRoute(pathnameOrSlug: string): boolean {
    const segments = routeSegments(pathnameOrSlug);
    const slug = segments[0] || "shop";
    // 具体画布项目由 /canvas/:id 自己加载；不要在认证恢复阶段额外预加载画布列表。
    if (slug === "canvas" && segments.length > 1) return true;
    if (slug === "skills" && segments[2] === "edit") {
        warm("skillWorkbench");
        return true;
    }
    if (slug === "plugins" && segments[1] === "eagle") {
        warm("eagleLibrary");
        return true;
    }
    if (slug === "toolbox") {
        if (segments[1] === "image") warm("imageWorkbench");
        if (segments[1] === "video") warm("videoWorkbench");
        return true;
    }
    if (slug === "shop") {
        // 电商画布由路由单独加载；其余电商页先下载外壳再下载子页面，两段并行取，切换时不再多等一轮。
        if (segments[1] === "canvas") return true;
        warm("shop");
        preloadShopPage(`/${segments.join("/")}`);
        return true;
    }
    const key = workspaceRouteSlugs[slug];
    if (key) warm(key);
    return Boolean(key);
}

/**
 * 刷新时与登录会话恢复并行下载工作区外壳和当前页面代码。
 * 否则要等会话、本地缓存恢复完成后才开始下载，页面多等好几轮。
 * 非公开页面只在本机记得已登录账号时预取，避免游客被重定向到登录页前白白下载。
 */
export function preloadWorkspaceStartup(pathname: string, rememberedUser: boolean) {
    const segments = routeSegments(pathname);
    if (!rememberedUser) return;
    if (!preloadWorkspaceRoute(pathname)) return;
    void workspaceLayout.preload().catch(() => undefined);
    if (segments[0] === "canvas" && segments.length > 1) warm("canvasProject");
}
