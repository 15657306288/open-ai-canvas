import type { CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";

const HOME_TEXT_DOCUMENT_EXTENSIONS = [".pdf", ".txt", ".md", ".csv", ".json", ".html", ".xml", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx"];

export type HomeAttachmentKind = "image" | "video" | "audio" | "file";
export const HOME_ATTACHMENT_KINDS: HomeAttachmentKind[] = ["image", "video", "audio", "file"];

export const HOME_ATTACHMENT_ACCEPT: Record<HomeAttachmentKind, string> = {
    image: "image/*",
    video: "video/*",
    audio: "audio/*",
    file: HOME_TEXT_DOCUMENT_EXTENSIONS.join(","),
};

const HOME_MENTION_LABEL: Record<HomeAttachmentKind, string> = {
    image: "图片",
    video: "视频",
    audio: "音频",
    file: "文件",
};

export function homeAttachmentKind(file: File): HomeAttachmentKind | null {
    const kind = file.type.split("/", 1)[0];
    if (kind === "image" || kind === "video" || kind === "audio") return kind;
    const name = file.name.toLowerCase();
    return kind === "text" || HOME_TEXT_DOCUMENT_EXTENSIONS.some((extension) => name.endsWith(extension)) ? "file" : null;
}

export function countHomeAttachments(files: File[]): Record<HomeAttachmentKind, number> {
    const counts: Record<HomeAttachmentKind, number> = { image: 0, video: 0, audio: 0, file: 0 };
    for (const file of files) {
        const kind = homeAttachmentKind(file);
        if (kind) counts[kind] += 1;
    }
    return counts;
}

export function homeMentionReferences(previews: { file: File; url: string }[]): CanvasResourceReference[] {
    const counts: Record<HomeAttachmentKind, number> = { image: 0, video: 0, audio: 0, file: 0 };
    return previews.map(({ file, url }, index) => {
        const kind = homeAttachmentKind(file) || "image";
        const label = `${HOME_MENTION_LABEL[kind]}${++counts[kind]}`;
        return {
            id: `home-attachment:${index}`,
            nodeId: `home-attachment:${index}`,
            kind: kind === "file" ? "text" : kind,
            label,
            title: file.name,
            previewUrl: url || undefined,
            active: true,
            mentionToken: `@${label}`,
        };
    });
}

export function relabelHomeMentions(prompt: string, mapping: [from: string, to: string][]): string {
    const targets = new Map(mapping.filter(([from, to]) => from !== to));
    if (!targets.size) return prompt;
    const pattern = new RegExp(
        `@(${[...targets.keys()]
            .sort((a, b) => b.length - a.length)
            .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join("|")})(?![0-9])`,
        "g",
    );
    return prompt
        .replace(pattern, (_, label: string) => {
            const next = targets.get(label);
            return next ? `@${next}` : "";
        })
        .replace(/[ \t]{2,}/g, " ");
}

const attachmentKeys = new WeakMap<File, string>();
let nextAttachmentKey = 0;

export function homeAttachmentKey(file: File): string {
    let key = attachmentKeys.get(file);
    if (!key) {
        nextAttachmentKey += 1;
        key = `home-attachment-${nextAttachmentKey}`;
        attachmentKeys.set(file, key);
    }
    return key;
}
