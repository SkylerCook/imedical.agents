"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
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

        await open("dialog", theme, "&variant=rating");
        const rating = page.locator("#ratingEditor");
        const firstRound = page.locator('[data-rating-round="一"]:not(.l-btn-waiting)');
        const secondRound = page.locator('[data-rating-round="二"]:not(.l-btn-waiting)');
        const history = page.locator("#ratingHistory");
        const historyButton = page.locator("#showHistory");
        const historyDisabled = () => historyButton.evaluate(el => $(el).linkbutton("options").disabled);
        const firstLineDelta = await page.locator("#ratingFields").evaluate(form => {
            const center = el => {
                const style = getComputedStyle(el);
                return el.getBoundingClientRect().top + parseFloat(style.borderTopWidth) +
                    parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2;
            };
            return Math.abs(center(form.querySelector("label")) - center(form.querySelector("textarea")));
        });
        assert.ok(firstLineDelta <= 1, theme + " rating remark first line " + firstLineDelta);
        const remark = await page.locator("#ratingRemark").boundingBox();
        const actions = await page.locator("#ratingActions").boundingBox();
        assert.ok(remark.y + remark.height <= actions.y, theme + " rating remark is fully visible above actions");
        assert.ok(await historyDisabled());
        await page.locator("#efficiency5").click();
        await page.locator("#ratingRemark").fill("未保存");
        await page.locator("#discardRating").click();
        await rating.waitFor({state: "hidden"});
        await firstRound.click();
        assert.ok(await historyDisabled(), "closing creates no history");
        assert.equal(await page.locator("#ratingRemark").inputValue(), "");
        assert.equal(await page.locator("#efficiency4").getAttribute("aria-pressed"), "true");
        await page.locator("#quality2").click();
        await page.locator("#ratingRemark").fill("首条 <记录>");
        await page.locator("#saveRating").click();
        await rating.waitFor({state: "hidden"});
        await firstRound.click();
        assert.ok(await historyDisabled(), "the current round is editable, not a history entry");
        assert.equal(await page.locator("#quality2").getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator("#ratingRemark").inputValue(), "首条 <记录>");
        await page.locator("#ratingRemark").fill("不保存第一轮的改动");
        await page.locator("#discardRating:not(.l-btn-waiting)").click();
        await secondRound.click();
        assert.equal(await historyDisabled(), false);
        assert.equal(await page.locator("#quality4").getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator("#ratingRemark").inputValue(), "");
        await page.locator("#ratingRemark").fill("尚未保存的修改");
        await historyButton.click();
        await history.waitFor({state: "visible"});
        const historyRows = history.locator(".datagrid-view2 .datagrid-body tr.datagrid-row");
        assert.equal(await historyRows.count(), 1);
        assert.equal(await historyRows.locator('td[field="round"]').innerText(), "第一轮");
        assert.equal(await historyRows.locator('td[field="quality"]').innerText(), "2");
        assert.equal(await historyRows.locator('td[field="remark"]').innerText(), "首条 <记录>");
        await history.locator("xpath=ancestor::div[contains(@class,'window')][1]").locator(".panel-tool-close").click();
        await history.waitFor({state: "hidden"});
        assert.equal(await page.locator("#ratingRemark").inputValue(), "尚未保存的修改");
        await page.locator("#saveRating:not(.l-btn-waiting)").click();
        await secondRound.click();
        await page.locator("#showHistory:not(.l-btn-waiting)").click();
        assert.equal(await historyRows.count(), 1, "saving the second round must exclude it from its own history");
        assert.equal(await historyRows.locator('td[field="round"]').innerText(), "第一轮");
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


async function inspectQueryCorners(page, png) {
    // Read the composited screenshot. Computed radius alone cannot detect an opaque child covering it.
    return page.evaluate(async base64 => {
        const image = new Image();
        image.src = "data:image/png;base64," + base64;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d", {willReadFrequently:true});
        ctx.drawImage(image, 0, 0);
        const pixel = (x, y) => ctx.getImageData(x, y, 1, 1).data;
        const similar = (a, b) => [0, 1, 2].every(channel => Math.abs(a[channel] - b[channel]) <= 3);
        const upper = document.querySelector(".panel-slot").getBoundingClientRect();
        const lower = document.querySelector("#resultsPanel").getBoundingClientRect();
        const edges = [
            ["查询面板", "下", upper, Math.round(upper.bottom) - 1],
            ["表格面板", "上", lower, Math.round(lower.top)]
        ];
        const problems = [];
        for (const [label, vertical, bounds, y] of edges) {
            const left = Math.round(bounds.left), right = Math.round(bounds.right) - 1;
            const backdrop = pixel(left - 3, y), surface = pixel(left + 12, y);
            if (similar(surface, backdrop)) throw new Error("无法区分面板与页面背景：" + label);
            for (const [side, x] of [["左", left], ["右", right]]) {
                if (!similar(pixel(x, y), backdrop)) problems.push(label + side + vertical + "角");
            }
        }
        if (lower.top > upper.bottom) {
            const x = Math.round(upper.left);
            const reference = pixel(x - 3, Math.round(upper.bottom));
            for (let y = Math.round(upper.bottom); y < lower.top; ++y) {
                for (const sampleX of [x, Math.round((lower.left + lower.right) / 2), Math.round(lower.right) - 1]) {
                    if (!similar(pixel(sampleX, y), reference)) return problems.concat("查询与表格间的底色");
                }
            }
        }
        return problems;
    }, png.toString("base64"));
}

async function inspectQueryPager(page) {
    return page.locator("#resultsPanel .datagrid-pager").evaluate(el => {
        const controls = el.querySelector("table").getBoundingClientRect();
        const info = el.querySelector(".pagination-info");
        const stats = info.getBoundingClientRect(), bar = el.getBoundingClientRect();
        const accessible = [info, el.querySelector(".pagination-num"), el.querySelector(".pagination-page-list")].every(item => {
            const r = item.getBoundingClientRect();
            return item.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        });
        return {accessible, left:stats.left, right:controls.right, innerLeft:bar.left + el.clientLeft,
            innerRight:bar.left + el.clientLeft + el.clientWidth,
            separated:stats.right <= controls.left + 1 || stats.bottom <= controls.top + 1,
            inViewport:bar.right <= window.innerWidth + 1 && bar.bottom <= window.innerHeight + 1};
    });
}

test("query screenshot review covers combined findings and the rendered seam after a repair", async t => {
    const {runtime} = loadPlaywright({projectRoot:root, runtimeModule:process.env.PLAYWRIGHT_RUNTIME_MODULE});
    const browser = await runtime.chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport:{width:1100, height:680}, deviceScaleFactor:1});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("requestfailed", request => errors.push(request.url()));
    const output = process.env.BS_QUERY_REVIEW_DIR;
    const cases = [
        {name:"control", theme:"pure", expected:[]},
        {name:"initial", theme:"pure", expected:["查询面板与表格之间的间距", "查询面板标题图标"]},
        {name:"revised", theme:"pure", expected:["查询面板左下角", "查询面板右下角"]},
        {name:"ihos", theme:"vben", expected:[]}
    ];
    const captures = [];
    for (const sample of cases) {
        const url = pathToFileURL(path.join(samples, "query.html"));
        url.searchParams.set("theme", sample.theme);
        await page.goto(url.href);
        await page.locator("#resultsPanel .datagrid-body .row-detail").first().waitFor();
        await page.evaluate(async () => { await document.fonts.ready; });
        if (sample.name === "initial") {
            await page.addStyleTag({content:"main.frame { gap:0 } .panel-slot .panel-icon { visibility:hidden }"});
        } else if (sample.name === "revised") {
            // Preserve HISUI's real border-radius. A painted child of the wrapper fills the two cutouts.
            await page.addStyleTag({content:
                ".panel-slot > .panel { position:relative } .panel-slot > .panel::after {" +
                "content:''; position:absolute; inset:auto 0 0; height:8px; background:white; pointer-events:none }"});
        }
        if (sample.name === "control" || sample.name === "ihos") {
            for (const width of [360, 480, 1100]) {
                await page.setViewportSize({width, height:680});
                await page.waitForFunction(() => {
                    const slot = document.querySelector("#resultsPanel").getBoundingClientRect();
                    const pager = document.querySelector("#resultsPanel .datagrid-pager").getBoundingClientRect();
                    return Math.abs(slot.right - pager.right) <= 1 && Math.abs(slot.bottom - pager.bottom) <= 1;
                }, null, {timeout:5000});
                const pager = await inspectQueryPager(page);
                assert.ok(pager.separated && pager.accessible && pager.inViewport, JSON.stringify({width, pager}));
                assert.ok(pager.left < pager.innerLeft + 24 && pager.right > pager.innerRight - 24,
                    "statistics and controls align to opposite edges: " + JSON.stringify({width, pager}));
                const gutter = await page.locator(".panel-slot").evaluate(el => el.getBoundingClientRect().left);
                assert.equal(gutter, sample.theme === "vben" ? 0 : width <= 600 ? 10 : 15);
            }
        }
        const gap = await page.evaluate(() => document.querySelector("#resultsPanel").getBoundingClientRect().top -
            document.querySelector(".panel-slot").getBoundingClientRect().bottom);
        assert.equal(gap, sample.name === "ihos" || sample.name === "initial" ? 0 : 10);
        const png = await page.screenshot({animations:"disabled"});
        const findings = await page.evaluate(inspectQuery);
        if (sample.theme === "pure") findings.push(...await inspectQueryCorners(page, png));
        assert.deepEqual(findings, sample.expected, sample.name);
        if (output) captures.push({sample, png});
    }
    assert.deepEqual(errors, []);
    if (output) {
        await fs.mkdir(output, {recursive:true});
        const batch = await fs.mkdtemp(path.join(output, "query-"));
        await fs.mkdir(path.join(batch, "screens"));
        const answers = [];
        for (const {sample, png} of captures) {
            const file = sample.theme + "-" + randomUUID() + ".png";
            await fs.writeFile(path.join(batch, "screens", file), png);
            answers.push({file, case:sample.name, theme:sample.theme, expected:sample.expected});
        }
        await fs.writeFile(path.join(batch, "answers.json"), JSON.stringify(answers, null, 2) + "\n");
        t.diagnostic("匿名截图目录：" + path.join(batch, "screens"));
    }
});

test("query row numbers, selection and actions stay frozen while business columns scroll", async t => {
    const { runtime } = loadPlaywright({projectRoot: root, runtimeModule: process.env.PLAYWRIGHT_RUNTIME_MODULE});
    const browser = await runtime.chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || undefined});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 400, height: 720}});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("requestfailed", req => errors.push(req.url()));
    const hostButtons = process.env.MARYBTNBAR_RUNTIME_DIR;
    for (const theme of ["pure", "vben"]) {
        for (const buttonDir of hostButtons ? [null, hostButtons] : [null]) {
            const url = pathToFileURL(path.join(samples, "query.html"));
            url.searchParams.set("theme", theme);
            await page.goto(url.href);
            const fixed = page.locator("#resultsPanel .datagrid-view1");
            const scrolling = page.locator("#resultsPanel .datagrid-view2");
            await fixed.locator('td[field="action"] a').first().waitFor();
            if (buttonDir) {
                await page.addStyleTag({path: path.join(buttonDir, "marybtnbar.css")});
                await page.addScriptTag({path: path.join(buttonDir, "marybtnbar.js")});
                await page.getByRole("button", {name:"查询"}).click();
                await fixed.locator('td[field="action"] .marybtnbar a').first().waitFor();
            }
            const headings = view => view.locator(".datagrid-header-row td").evaluateAll(cells =>
                cells.map(cell => cell.getAttribute("field") || cell.innerText.trim()));
            assert.deepEqual(await headings(fixed), ["序号", "check", "action"]);
            assert.deepEqual(await headings(scrolling), ["id", "name", "category", "status"]);

            const all = fixed.locator(".datagrid-header input[type=checkbox]");
            const checkedCount = () => fixed.locator(".datagrid-body input:checked").count();
            await all.check();
            assert.equal(await checkedCount(), 3);
            await all.uncheck();
            assert.equal(await checkedCount(), 0);

            const action = fixed.locator('.datagrid-body td[field="action"] a').nth(1);
            const id = scrolling.locator('.datagrid-body td[field="id"]').nth(1);
            const initialAction = await action.boundingBox(), initialId = await id.boundingBox();
            const distance = await scrolling.locator(".datagrid-body").evaluate(body => {
                body.scrollLeft = body.scrollWidth;
                return body.scrollLeft;
            });
            assert.ok(distance > 20, theme + " has an actual horizontal overflow");
            assert.equal((await action.boundingBox()).x, initialAction.x);
            assert.ok(Math.abs(initialId.x - (await id.boundingBox()).x - distance) <= 1);
            await action.click();
            assert.match(await page.locator(".messager-window").innerText(), /A002\s+申请单二\s+待处理/);
            await page.locator(".messager-window").getByText("确定", {exact:true}).click();
            assert.equal(await checkedCount(), 0);
        }
    }
    assert.deepEqual(errors, []);
});

// Measure the visible HISUI window rather than the content area's padding.
function inspectDialogEdges() {
    const frame = document.querySelector(".window .dialog-button").closest(".window").getBoundingClientRect();
    return {
        left: frame.left,
        top: frame.top,
        right: document.documentElement.clientWidth - frame.right,
        bottom: document.documentElement.clientHeight - frame.bottom
    };
}

test("fixed and grid dialogs leave a reachable footer inside the viewport on open and resize", async t => {
    const {runtime} = loadPlaywright({projectRoot: root, runtimeModule: process.env.PLAYWRIGHT_RUNTIME_MODULE});
    const browser = await runtime.chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || undefined});
    t.after(() => browser.close());
    const narrow = {width: 540, height: 385}, wide = {width: 1200, height: 800};
    const page = await browser.newPage({viewport: narrow});
    const check = async (stage) => {
        const edges = await page.evaluate(inspectDialogEdges);
        for (const [side, pixels] of Object.entries(edges)) {
            assert.ok(pixels >= 20, stage + " " + side + ": " + pixels);
        }
        await page.locator("#cancel").click({trial: true});
    };
    async function resizeTo(viewport) {
        await page.setViewportSize(viewport);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    for (const theme of ["pure", "vben"]) {
        for (const [name, opener] of [["dialog", "#reopen"], ["grid-dialog", "#selectItem"]]) {
            const url = pathToFileURL(path.join(samples, name + ".html"));
            url.searchParams.set("theme", theme);
            await page.goto(url.href);
            await page.locator(".window .dialog-button").waitFor();
            const sample = theme + "/" + name;
            await check(sample + " initial narrow");
            await resizeTo(wide);
            await check(sample + " expanded");
            await resizeTo(narrow);
            await check(sample + " narrowed while open");
            await page.locator("#cancel").click();
            await page.locator(".window").waitFor({state: "hidden"});
            await resizeTo(wide);
            await page.locator(opener).click();
            await check(sample + " reopened after resize");
            await resizeTo(narrow);
        }
    }
    // Deliberately reserve 20px in total, the old behavior. All four edges should fail.
    await page.evaluate(() => $("#chooser").dialog("resize", {
        width: document.documentElement.clientWidth - 20, height: document.documentElement.clientHeight - 20
    }).dialog("center"));
    const bad = await page.evaluate(inspectDialogEdges);
    assert.deepEqual(Object.keys(bad).filter(side => bad[side] < 20), ["left", "top", "right", "bottom"]);
});
