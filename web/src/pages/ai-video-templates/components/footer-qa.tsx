import { memo, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { AIVideoTemplateQA } from "@/types/ai-video-template";

type FaqBlockProps = {
    title?: string;
    intro?: ReactNode;
    faq?: AIVideoTemplateQA[];
    id?: string;
};

export const DEFAULT_DIRECTORY_FAQ: AIVideoTemplateQA[] = [
    {
        question: "AI 视频模板是如何工作的？",
        answer: "选择一个参考视频模板并上传你的商品图、人像或宠物照片，系统会自动复用参考片的镜头运动、节奏与氛围，生成由你上传的主体出镜的全新同款视频。",
    },
    {
        question: "上传什么样的参考照片生成效果更好？",
        answer: "建议上传主体居中、光线清晰、背景简洁的高清 JPG/PNG/WEBP 图片；如果替换商品，尽量露出完整包装和标签细节；如果替换人物，建议正脸或半身清晰照。",
    },
    {
        question: "视频生成失败会扣除积分吗？",
        answer: "不会。如果任务因模型波动或内容校验未能成功完成，系统会自动退还本次预占积分，你可调整照片或补充指令后直接重试。",
    },
    {
        question: "生成的视频可以在哪里查看和复用？",
        answer: "生成完成后可直接在线前后对比、下载本地 MP4，也可一键保存到「素材库」，后续随时拖入画布工作台继续剪辑或二次创作。",
    },
];

export const FaqBlock = memo(function FaqBlock({ title, intro, faq, id = "faq" }: FaqBlockProps) {
    const items = (faq || []).filter((item) => item.question && item.answer);
    if (items.length === 0) return null;

    return (
        <section className="aivt-split" id={id} aria-labelledby={`${id}-title`}>
            <div className="aivt-split-aside">
                <p className="aivt-eyebrow">常见问题</p>
                <h2 id={`${id}-title`} className="aivt-serif aivt-h2">
                    {title || "常见问题解答"}
                </h2>
                {intro}
            </div>
            <div className="aivt-faq">
                {items.map((item, idx) => (
                    <details key={idx} className="aivt-faq-item">
                        <summary>
                            <span>{item.question}</span>
                            <Plus className="aivt-faq-icon" aria-hidden="true" />
                        </summary>
                        <p>{item.answer}</p>
                    </details>
                ))}
            </div>
        </section>
    );
});

export const FooterQA = memo(function FooterQA({ faq }: { faq?: AIVideoTemplateQA[] }) {
    const items = faq && faq.length > 0 ? faq : DEFAULT_DIRECTORY_FAQ;
    return (
        <footer className="aivt-list-footer">
            <FaqBlock faq={items} id="aivt-directory-faq" />
        </footer>
    );
});
