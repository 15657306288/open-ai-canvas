export function isGuestWorkspacePath(pathname: string) {
    return (
        pathname === "/" ||
        pathname === "/create" ||
        pathname === "/inspirations" ||
        pathname === "/ai-video-templates" ||
        pathname.startsWith("/ai-video-templates/") ||
        pathname.startsWith("/skills/guide/")
    );
}
