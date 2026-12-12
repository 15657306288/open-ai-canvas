import { Link } from "react-router";
import { CommerceModeGlyph } from "./commerce-rail-icon";
import "./workspace-mode-entry.css";

export function WorkspaceModeEntry({ onOpen }: { onOpen: () => void }) {
    return (
        <div className="workspace-mode-entry">
            <Link to="/shop" className="creation-mode-trigger" aria-label="电商工作台首页" onClick={onOpen}>
                <CommerceModeGlyph className="creation-mode-commerce-glyph size-5" />
                <span>电商</span>
            </Link>
        </div>
    );
}
