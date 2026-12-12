import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { observeModalVisibility } from "../src/lib/modal-visibility";

test("tracks retained, nested and removed modal portals without reacting to editor styles", async () => {
    const window = new Window();
    const document = window.document;
    const stop = observeModalVisibility(document as unknown as Document);
    const settle = () => window.happyDOM.waitUntilComplete();
    try {
        const portal = document.createElement("div");
        portal.innerHTML = '<div class="ant-modal-wrap" style="display: none"></div><div class="ant-modal-wrap" style="display: none"></div>';
        document.body.append(portal);
        await settle();
        expect(document.body.hasAttribute("data-modal-open")).toBe(false);
        const [first, second] = Array.from(portal.children) as HTMLElement[];
        first.style.display = "";
        await settle();
        expect(document.body.hasAttribute("data-modal-open")).toBe(true);
        second.style.display = "";
        first.style.display = "none";
        await settle();
        expect(document.body.hasAttribute("data-modal-open")).toBe(true);
        second.remove();
        await settle();
        expect(document.body.hasAttribute("data-modal-open")).toBe(false);
        const editor = document.createElement("textarea");
        document.body.append(editor);
        await settle();
        for (let i = 0; i < 30; i++) editor.style.height = `${i}px`;
        await settle();
        expect(document.body.hasAttribute("data-modal-open")).toBe(false);
        first.style.display = "";
        await settle();
        expect(document.body.hasAttribute("data-modal-open")).toBe(true);
        stop();
        expect(document.body.hasAttribute("data-modal-open")).toBe(false);
    } finally {
        stop();
        await window.happyDOM.close();
    }
});
