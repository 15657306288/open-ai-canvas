import { afterAll, expect, test } from "bun:test";
import { Window } from "happy-dom";

const dom = new Window({ url: "http://localhost/create" });
for (const [key, value] of Object.entries({ window: dom, document: dom.document, navigator: dom.navigator, HTMLElement: dom.HTMLElement, Node: dom.Node, Event: dom.Event, IS_REACT_ACT_ENVIRONMENT: true })) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { act, useRef } = await import("react");
const { createRoot } = await import("react-dom/client");
const { useNativeDropState } = await import("../../src/hooks/use-native-drop-state");
const { installNativeFileDropGuard } = await import("../../src/lib/native-file-drop-guard");
afterAll(() => dom.happyDOM.abort());

test("file drops outside upload zones cannot navigate; text and target handlers keep ownership", () => {
    const dispose = installNativeFileDropGuard(dom as unknown as Window);
    const target = document.createElement("div");
    document.body.append(target);
    let received = 0;
    const event = (type: string, types: string[]) => {
        const value = new dom.Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(value, "dataTransfer", { value: { types } });
        return value;
    };
    target.addEventListener("drop", (e) => {
        expect(e.defaultPrevented).toBe(false);
        received++;
    });
    const file = event("drop", ["Files"]);
    target.dispatchEvent(file);
    expect(received).toBe(1);
    expect(file.defaultPrevented).toBe(true);
    const text = event("dragover", ["text/plain"]);
    target.dispatchEvent(text);
    expect(text.defaultPrevented).toBe(false);
    dispose();
    const after = event("drop", ["Files"]);
    target.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
    target.remove();
});

test("native reference chip hover resets its reference identity on cancel", async () => {
    function Chip() {
        const [id, setId] = useNativeDropState<string | null>(undefined, null);
        return <div data-reference={id} onDragOver={() => setId("reference-1")} />;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(() => root.render(<Chip />));
    await act(() => host.firstElementChild!.dispatchEvent(new dom.Event("dragover", { bubbles: true })));
    expect(host.firstElementChild!.getAttribute("data-reference")).toBe("reference-1");
    await act(() => dom.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape" })));
    expect(host.firstElementChild!.hasAttribute("data-reference")).toBe(false);
    await act(() => root.unmount());
    host.remove();
});

test("cancel, exit, nested drop, inactivity and repeated drags reset hover and depth", async () => {
    let depth: { current: number };
    let uploaded = 0;
    function Target() {
        depth = useRef(0);
        const [active, setActive] = useNativeDropState(() => {
            depth.current = 0;
        });
        return (
            <div
                data-active={active}
                onDragEnter={() => {
                    depth.current++;
                    setActive(true);
                }}
            >
                <span
                    onDrop={(event) => {
                        expect(event.defaultPrevented).toBe(false);
                        event.preventDefault();
                        event.stopPropagation();
                        uploaded++;
                    }}
                >
                    upload
                </span>
            </div>
        );
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(() => root.render(<Target />));
    const enter = async () => act(() => host.firstElementChild!.dispatchEvent(new dom.Event("dragenter", { bubbles: true })));
    const active = () => host.firstElementChild!.getAttribute("data-active");
    // An OS drag can finish before React flushes the hover render/effect.
    await act(() => {
        host.firstElementChild!.dispatchEvent(new dom.Event("dragenter", { bubbles: true }));
        dom.dispatchEvent(new dom.Event("dragend"));
    });
    expect(active()).toBe("false");
    expect(depth!.current).toBe(0);
    for (const type of ["dragend", "blur", "pointerdown", "pointerup", "pagehide"]) {
        await enter();
        expect(active()).toBe("true");
        await act(() => dom.dispatchEvent(new dom.Event(type)));
        expect(active()).toBe("false");
        expect(depth!.current).toBe(0);
    }
    await enter();
    await act(() => dom.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape" })));
    expect(active()).toBe("false");
    await enter();
    await act(() => host.querySelector("span")!.dispatchEvent(new dom.Event("drop", { bubbles: true, cancelable: true })));
    expect(uploaded).toBe(1);
    expect(active()).toBe("false");
    expect(depth!.current).toBe(0);
    await enter();
    await act(() => dom.dispatchEvent(new dom.MouseEvent("dragleave", { clientX: 0, clientY: 0 })));
    expect(active()).toBe("false");
    await enter();
    for (let i = 0; i < 5; i++) {
        await act(async () => {
            await new Promise((r) => setTimeout(r, 400));
            dom.dispatchEvent(new dom.Event("dragover"));
        });
    }
    expect(active()).toBe("true");
    await act(async () => {
        await new Promise((r) => setTimeout(r, 1650));
    });
    expect(active()).toBe("false");
    expect(depth!.current).toBe(0);
    await enter();
    await act(() => root.unmount());
    await new Promise((r) => setTimeout(r, 1600));
    host.remove();
}, 10000);
