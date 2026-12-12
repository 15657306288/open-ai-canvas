import { expect, test } from "bun:test";
import { createElement } from "react";
import { lazyAdminPage, preloadAdminPage, registerAdminPageRoutes } from "../src/pages/admin/admin-page-loader";

test("admin prefetch loads only matching navigation intent and reuses loaded code", async () => {
    const calls: string[] = [];
    const makePage = (name: string) =>
        lazyAdminPage(async () => {
            calls.push(name);
            return { default: () => null };
        });
    const users = makePage("users");
    const logs = makePage("logs");
    const skills = makePage("skills");
    registerAdminPageRoutes([
        {
            children: [
                {
                    path: "/admin",
                    children: [
                        { path: "users", element: createElement(users) },
                        { path: "logs", element: createElement(logs) },
                        { path: "skills/:id/edit", element: createElement(skills) },
                    ],
                },
            ],
        },
    ]);
    await Promise.resolve();
    expect(calls).toEqual([]);
    preloadAdminPage("/admin/users");
    await Promise.resolve();
    expect(calls).toEqual(["users"]);
    preloadAdminPage("/admin/users");
    preloadAdminPage("/admin/skills/example/edit");
    preloadAdminPage("/admin-unknown/logs");
    preloadAdminPage("/admin/not-a-route");
    await Promise.resolve();
    expect(calls).toEqual(["users", "skills"]);
});

test("failed speculative prefetch can retry on the next navigation intent", async () => {
    let attempts = 0;
    const page = lazyAdminPage(async () => {
        if (++attempts === 1) throw new Error("temporary network failure");
        return { default: () => null };
    });
    registerAdminPageRoutes([{ path: "/admin", children: [{ index: true, element: createElement(page) }] }]);
    preloadAdminPage("/admin");
    await new Promise((resolve) => setTimeout(resolve, 0));
    preloadAdminPage("/admin");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(attempts).toBe(2);
});
