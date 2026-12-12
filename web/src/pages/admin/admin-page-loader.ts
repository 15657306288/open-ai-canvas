import { isValidElement, type ComponentType } from "react";
import { matchRoutes, type RouteObject } from "react-router";
import { preloadableLazy, type PreloadableComponent } from "@/lib/preloadable-lazy";

let adminRoutes: RouteObject[] = [];

// 后台路由页面都不接收 props。
type AdminPageModule = { default: ComponentType };

export function lazyAdminPage(factory: () => Promise<AdminPageModule>) {
    return preloadableLazy(factory);
}

/** Use the actual route table so dynamic admin paths share the same cached component. */
export function registerAdminPageRoutes(routes: RouteObject[]) {
    for (const route of routes) {
        if (route.path === "/admin") {
            adminRoutes = route.children || [];
            return;
        }
        if (route.children) registerAdminPageRoutes(route.children);
    }
}

export function preloadAdminPage(path: string) {
    if (path !== "/admin" && !path.startsWith("/admin/")) return;
    const matches = matchRoutes(adminRoutes, path, "/admin");
    for (const match of matches || []) {
        const element = match.route.element;
        if (!isValidElement(element) || typeof element.type !== "function") continue;
        const page = element.type as PreloadableComponent<object>;
        // Prefetch only navigation intent, never the entire admin application.
        void page.preload?.().catch(() => undefined);
    }
}

export function preloadAdminLink(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const link = target.closest<HTMLAnchorElement>("a[href]");
    if (link && link.origin === window.location.origin) preloadAdminPage(link.pathname);
}
