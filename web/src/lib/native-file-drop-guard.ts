// Run at window bubble phase so upload zones can consume the original event first.
export function installNativeFileDropGuard(target: Window = window) {
    const preventNavigation = (event: DragEvent) => {
        if (Array.from(event.dataTransfer?.types || []).includes("Files")) event.preventDefault();
    };
    target.addEventListener("dragover", preventNavigation);
    target.addEventListener("drop", preventNavigation);
    return () => {
        target.removeEventListener("dragover", preventNavigation);
        target.removeEventListener("drop", preventNavigation);
    };
}
