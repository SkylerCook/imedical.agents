"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { loadPlaywright } = require("../lib/playwright-runner");

const root = path.resolve(process.env.IRIS_UI_CAPABILITY_ROOT || path.join(__dirname, "../.."));
const samples = path.join(root, "plugins/iris-ui/templates/bs");
const pages = ["query", "home", "login", "about", "navigation", "form", "dialog", "grid-dialog", "controls"];

// This measurement is scoped to the anonymous standard-query sample. Whole-page review
// still compares the actual target page with its board, including host-specific variations.
function inspectQuery() {
    const query = $("#queryPanel").panel("panel")[0];
    const results = document.querySelector("#resultsPanel");
    const grid = $("#queryGrid");
    const bar = document.querySelector("#batchAction").closest(".datagrid-toolbar");
    const icon = query.querySelector(".panel-header .panel-icon");
    const problems = [];
    if (window.HISUIStyleCode === "pure" &&
        Math.abs(results.getBoundingClientRect().top - query.getBoundingClientRect().bottom - 10) > 0.5) {
        problems.push("查询面板与表格之间的间距");
    }
    if (!bar || !grid.datagrid("getPanel")[0].contains(bar)) problems.push("批量操作的工具栏归属");
    if (!icon || !icon.getClientRects().length || getComputedStyle(icon).visibility === "hidden") {
        problems.push("查询面板标题图标");
    }
    return problems;
}

test("HISUI offline BS examples and standard-query review controls", async t => {
    const { runtime } = loadPlaywright({projectRoot: root, runtimeModule: process.env.PLAYWRIGHT_RUNTIME_MODULE});
    const browser = await runtime.chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || undefined});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 1366, height: 768}});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("requestfailed", req => errors.push(req.url()));
    const open = async (name, theme, extra = "") => {
        const url = pathToFileURL(path.join(samples, name + ".html"));
        url.search = "theme=" + theme + extra;
        await page.goto(url.href);
        await page.evaluate(() => new Promise(resolve => $(resolve)));
    };
    for (const theme of ["pure", "vben"]) {
        for (const name of pages) {
            await open(name, theme);
            assert.equal(await page.evaluate(() => window.HISUIStyleCode), theme);
            assert.ok(await page.locator("body .panel, body .l-btn, body .tabs-container").count(), name);
        }
        for (const name of ["dialog", "grid-dialog"]) {
            await open(name, theme);
            const footer = page.locator(".dialog-button.footer-buttons");
            const geometry = await footer.evaluate(el => {
                const bar = el.getBoundingClientRect();
                const buttons = Array.from(el.children, child => child.getBoundingClientRect());
                const [cancel, primary] = buttons;
                return {
                    first: el.firstElementChild.id, secondary: el.firstElementChild.classList.contains("white"),
                    between: primary.left - cancel.right, above: cancel.top - bar.top, below: bar.bottom - cancel.bottom,
                    center: (primary.right + cancel.left - bar.right - bar.left) / 2
                };
            });
            assert.equal(geometry.first, "cancel");
            assert.ok(geometry.secondary);
            for (const key of ["between", "above", "below"]) {
                assert.ok(Math.abs(geometry[key] - 20) <= 1, name + " " + theme + " " + key);
            }
            assert.ok(Math.abs(geometry.center) <= 1);
        }
        await open("dialog", theme);
        const aligned = await page.evaluate(() => {
            const bounds = selector => document.querySelector(selector).getBoundingClientRect();
            const label = bounds('label[for="enabled"]'), box = bounds("#enabled + label.checkbox");
            return label.right <= box.left && Math.abs(box.left - bounds("#entryName").left) <= 1;
        });
        assert.ok(aligned, "boolean and text controls share the same value column");
        const before = await page.locator("#enabled").isChecked();
        await page.locator('label[for="enabled"]').click();
        assert.notEqual(await page.locator("#enabled").isChecked(), before);
        await open("query", theme);
        assert.deepEqual(await page.evaluate(inspectQuery), []);
        const batchDisabled = () => page.locator("#batchAction").evaluate(el => $(el).linkbutton("options").disabled);
        assert.ok(await batchDisabled());
        await page.locator(".datagrid-body input[type=checkbox]").first().check();
        assert.equal(await batchDisabled(), false);
        await page.locator("#batchAction").click();
        assert.ok(await batchDisabled());
        await open("query", theme, "&state=empty");
        assert.equal(await page.evaluate(() => $("#queryGrid").datagrid("getRows").length), 0);
    }

    await open("query", "pure");
    await page.locator("#filters").evaluate(el => el.append(document.createElement("label")));
    assert.deepEqual(await page.evaluate(inspectQuery), []);
    for (const [change, expected] of [
        [() => document.querySelector(".frame").style.gap = "0px", "查询面板与表格之间的间距"],
        [() => document.querySelector("#filters").append(document.querySelector("#batchAction")), "批量操作的工具栏归属"],
        [() => $("#queryPanel").panel("panel").find(".panel-icon").remove(), "查询面板标题图标"]
    ]) {
        await open("query", "pure");
        await page.evaluate(change);
        assert.deepEqual(await page.evaluate(inspectQuery), [expected]);
    }
    assert.deepEqual(errors, []);
});
