import { expect, test } from "bun:test";

import type { GalleryBatch, GalleryFilter } from "../src/pages/workbench/workbench-gallery";
import { filterVideoGalleryTiles } from "../src/pages/workbench/workbench-gallery-filters";

test("混合批次的视频筛选只保留对应状态的卡片，同时保留原批次操作对象", () => {
    const batch = {
        prompt: "批次原始提示词",
        toolName: "商品展示",
        tiles: [
            { type: "output", key: "done-a", task: { prompt: "红色产品" } },
            { type: "output", key: "done-b", task: { prompt: "蓝色产品" } },
            { type: "loading", key: "loading", task: { prompt: "等待封面", status: "succeeded" } },
            { type: "active", key: "running", task: { prompt: "生成中的产品", status: "running" } },
            { type: "failed", key: "failed", task: { prompt: "失败的产品", status: "failed" } },
            { type: "failed", key: "cancelled", task: { prompt: "取消的产品", status: "cancelled" } },
            { type: "pending", key: "submitting", state: "submitting" },
            { type: "pending", key: "unsubmitted", state: "unsubmitted" },
        ],
    } as GalleryBatch;
    const cases: Array<[GalleryFilter, string[]]> = [
        ["done", ["done-a", "done-b", "loading"]],
        ["active", ["running", "submitting"]],
        ["failed", ["failed", "cancelled", "unsubmitted"]],
    ];
    for (const [filter, expected] of cases) expect(filterVideoGalleryTiles(batch, filter).map((tile) => tile.key)).toEqual(expected);
    expect(filterVideoGalleryTiles(batch, "all")).toHaveLength(8);
    expect(filterVideoGalleryTiles(batch, "done", "蓝色").map((tile) => tile.key)).toEqual(["done-b"]);
    expect(filterVideoGalleryTiles(batch, "failed", "蓝色")).toEqual([]);
    expect(filterVideoGalleryTiles(batch, "active", "商品展示")).toHaveLength(2);
    expect(batch.tiles).toHaveLength(8);
});

test("筛选未改变单任务卡片时保留数组身份，让状态切换与搜索复用已有卡片", () => {
    const batch = {
        prompt: "蓝色产品",
        toolName: "商品展示",
        tiles: [{ type: "output", key: "done", task: { prompt: "蓝色产品" } }],
    } as GalleryBatch;
    expect(filterVideoGalleryTiles(batch, "all")).toBe(batch.tiles);
    expect(filterVideoGalleryTiles(batch, "done")).toBe(batch.tiles);
    expect(filterVideoGalleryTiles(batch, "done", "蓝色")).toBe(batch.tiles);
    expect(filterVideoGalleryTiles(batch, "all", " 商品展示 ")).toBe(batch.tiles);
    expect(filterVideoGalleryTiles(batch, "active")).toEqual([]);
    expect(filterVideoGalleryTiles(batch, "all", "红色")).toEqual([]);
});
