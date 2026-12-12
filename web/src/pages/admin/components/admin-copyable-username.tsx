import { Typography } from "antd";

/** CSS 截断文字，复制按钮独立占位，避免每行触发 Typography 的二分布局测量。 */
export function AdminCopyableUsername({ username }: { username: string }) {
    return (
        <span className="flex min-w-0 items-center text-xs text-foreground/45">
            <span className="min-w-0 truncate" title={`@${username}`}>
                @{username}
            </span>
            <Typography.Text className="shrink-0 text-xs" copyable={{ text: username, tooltips: ["复制用户名", "已复制"] }} />
        </span>
    );
}
