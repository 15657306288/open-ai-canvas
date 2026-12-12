/** Avoid a body :has([style]) selector invalidating styles on every editor resize. */
export function observeModalVisibility(document: Document) {
    const body = document.body;
    const Observer = document.defaultView!.MutationObserver;
    const wraps = new Set<HTMLElement>();
    const publish = () => {
        const open = [...wraps].some((wrap) => wrap.isConnected && wrap.style.display !== "none");
        if (body.hasAttribute("data-modal-open") !== open) body.toggleAttribute("data-modal-open", open);
    };
    const attributes = new Observer(publish);
    const find = (node: Node) => {
        if (node.nodeType !== 1) return;
        const element = node as HTMLElement;
        const found = element.matches(".ant-modal-wrap") ? [element] : element.querySelectorAll<HTMLElement>(".ant-modal-wrap");
        for (const wrap of found) {
            if (wraps.has(wrap)) continue;
            wraps.add(wrap);
            attributes.observe(wrap, { attributes: true, attributeFilter: ["style"] });
        }
    };
    find(body);
    const children = new Observer((records) => {
        for (const record of records) for (const node of record.addedNodes) find(node);
        if ([...wraps].some((wrap) => !wrap.isConnected)) {
            attributes.disconnect();
            for (const wrap of wraps) {
                if (!wrap.isConnected) wraps.delete(wrap);
                else attributes.observe(wrap, { attributes: true, attributeFilter: ["style"] });
            }
        }
        publish();
    });
    // Text and editor attributes are deliberately not observed.
    children.observe(body, { childList: true, subtree: true });
    publish();
    return () => {
        children.disconnect();
        attributes.disconnect();
        wraps.clear();
        body.removeAttribute("data-modal-open");
    };
}
