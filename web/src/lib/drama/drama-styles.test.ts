import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_DRAMA_STYLE_ID, DRAMA_STYLE_CATEGORIES, DRAMA_STYLE_COLLECTIONS, DRAMA_STYLES, filterDramaStyles, findDramaStyle } from "./drama-styles";

test("style ids are unique and the default exists", () => {
    assert.equal(new Set(DRAMA_STYLES.map((style) => style.id)).size, DRAMA_STYLES.length);
    assert.ok(findDramaStyle(DEFAULT_DRAMA_STYLE_ID));
    assert.ok(DRAMA_STYLES.length > 200);
    assert.equal(new Set(DRAMA_STYLES.map((style) => style.name)).size, DRAMA_STYLES.length);
    assert.equal(new Set(DRAMA_STYLES.map((style) => style.prompt)).size, DRAMA_STYLES.length);
});

test("every category has styles and prompts fit the server limit", () => {
    for (const category of DRAMA_STYLE_CATEGORIES) assert.ok(filterDramaStyles(category.key, "").length > 0, category.label);
    for (const style of DRAMA_STYLES) {
        assert.ok(style.prompt.length <= 1200, style.name);
        for (const constraint of Object.values(style.detail)) assert.ok(style.prompt.includes(constraint), style.name);
        assert.match(style.prompt, /以原文及剧本为准/);
        if (style.coverBrief) assert.ok(!style.prompt.includes(style.coverBrief), style.name);
    }
});

test("the chosen preset carries its full art direction while preserving explicit story facts", () => {
    const style = findDramaStyle("live-palace")!;
    assert.match(style.detail.world, /朱红宫墙/);
    assert.match(style.detail.wardrobe, /织锦华服/);
    assert.match(style.prompt, /真人实拍/);
    assert.match(style.prompt, /墨绿/);
    assert.match(style.prompt, /宫墙/);
    assert.match(style.prompt, /华服/);
    assert.match(style.prompt, /不把示例元素强塞进每个镜头/);
    assert.match(findDramaStyle("3d-mecha")!.prompt, /机甲/);
});

test("collections and media filters intersect, and search ignores case", () => {
    for (const [key] of DRAMA_STYLE_COLLECTIONS) assert.ok(filterDramaStyles("all", "", key).length > 0, key);
    assert.equal(filterDramaStyles("live", "", "craft").length, 0);
    assert.equal(filterDramaStyles("all", "毛线", "materials")[0]?.id, "mat-knit");
    assert.ok(filterDramaStyles("all", "cg").length > 0);
    assert.equal(filterDramaStyles("all", "不存在的画风").length, 0);
});

test("search matches names and tags across categories", () => {
    assert.ok(filterDramaStyles("hot", "仙侠").some((style) => style.id === "3d-guoman"));
    assert.ok(filterDramaStyles("all", "霸总").length >= 2);
});
