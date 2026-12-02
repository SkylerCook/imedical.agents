"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { test } = require("node:test");
const { loadPlaywright } = require("../lib/playwright-runner");

function startFixture(t) {
    const child = spawn(process.execPath, [path.join(__dirname, "fixtures/iris-ui-server.cjs")], {
        windowsHide: true, stdio: ["pipe", "pipe", "inherit"]
    });
    const closed = new Promise(resolve => child.once("close", resolve));
    t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) child.stdin.end("stop\n");
        const stopped = await Promise.race([closed.then(() => true), new Promise(resolve => {
            setTimeout(() => resolve(false), 3000).unref();
        })]);
        if (!stopped) { child.kill(); await closed; }
    });
    return new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", code => reject(new Error("Fixture server exited " + code)));
        const lines = createInterface({ input: child.stdout });
        lines.once("line", line => {
            lines.close();
            try { resolve(new URL(JSON.parse(line).url)); } catch (error) { reject(error); }
        });
    });
}

function readModalGeometry() {
    const modal = document.querySelector("#nestedGridDialog");
    const filter = modal.querySelector("#nestedGridNorth");
    const native = document.querySelector("#nativeToolbar");
    const toolbar = modal.querySelector("#nestedGridToolbar");
    const windowRect = modal.closest(".window").getBoundingClientRect();
    const filterRect = filter.getBoundingClientRect();
    const toolbarRect = toolbar.getBoundingClientRect();
    const actionRect = toolbar.querySelector(".l-btn").getBoundingClientRect();
    return {
        measuredGap: toolbarRect.top - filterRect.bottom,
        nativeGap: parseFloat(getComputedStyle(filter.closest(".layout-panel-north")).borderBottomWidth),
        leftOffset: toolbarRect.left - filterRect.left,
        rightOffset: toolbarRect.right - filterRect.right,
        toolbarHeight: toolbarRect.height,
        referenceHeight: native.getBoundingClientRect().height,
        addedPadding: toolbar.classList.contains("fixture-extra-padding"),
        viewport: window.innerHeight,
        bounds: [windowRect.top, windowRect.bottom, filterRect.height, actionRect.height, actionRect.bottom],
        contained: filterRect.height > 0 && actionRect.height > 0 && windowRect.top >= -1 &&
            windowRect.bottom <= window.innerHeight + 1 && actionRect.bottom <= windowRect.bottom
    };
}

test("nested HISUI filters, native toolbar and simultaneous populated tree rows", { timeout: 60000 }, async t => {
    const address = await startFixture(t);
    assert.equal(address.hostname, "127.0.0.1");
    const { runtime } = loadPlaywright({projectRoot: path.join(__dirname, "../.."), runtimeModule: process.env.PLAYWRIGHT_RUNTIME_MODULE});
    const browser = await runtime.chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || undefined});
    t.after(() => browser.close());

    for (const theme of ["pure", "vben"]) {
        await t.test(theme, async sub => {
            const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
            sub.after(() => page.close());
            page.setDefaultTimeout(5000);
            const errors = [];
            page.on("pageerror", error => errors.push(error.message));
            await page.goto(new URL("/?theme=" + theme + "&width=625", address).href);
            try {
                await page.waitForFunction(() => document.querySelector("#fixtureStatus").textContent === "ready");
            } catch (error) {
                throw new Error("Fixture did not initialize: " + JSON.stringify(errors), { cause: error });
            }
            await page.locator("#openNestedGrid").click();
            const toolbar = page.locator("#nestedGridDialog #nestedGridToolbar");
            await toolbar.waitFor({state: "visible"});

            for (const viewport of [{ width: 1366, height: 768 }, { width: 830, height: 440 }]) {
                await page.setViewportSize(viewport);
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
                const native = await page.evaluate(readModalGeometry);
                assert.ok(native.contained, JSON.stringify(native));
                assert.ok(native.nativeGap > 0 && Math.abs(native.measuredGap - native.nativeGap) <= 1, JSON.stringify(native));
                assert.ok(Math.abs(native.leftOffset) <= 1 && Math.abs(native.rightOffset) <= 1, JSON.stringify(native));
                assert.ok(native.referenceHeight > 0 && Math.abs(native.toolbarHeight - native.referenceHeight) <= 1, JSON.stringify(native));

                await page.locator("#toggleNestedGridPadding").click();
                const padded = await page.evaluate(readModalGeometry);
                assert.equal(padded.addedPadding, true);
                assert.ok(padded.toolbarHeight > native.toolbarHeight, JSON.stringify(padded));
                assert.equal(padded.referenceHeight, native.referenceHeight);
                assert.ok(Math.abs(padded.measuredGap - native.measuredGap) <= 1, JSON.stringify(padded));
                await page.locator("#toggleNestedGridPadding").click();
                assert.ok(Math.abs((await page.evaluate(readModalGeometry)).toolbarHeight - native.toolbarHeight) <= 1);
                sub.diagnostic(viewport.width + "×" + viewport.height + " gap=" + native.measuredGap +
                    "px, toolbar=" + native.toolbarHeight + "px, added padding=" + padded.toolbarHeight + "px");
            }

            await page.locator("#closeNestedGrid").click();
            await toolbar.waitFor({state: "hidden"});
            const tree = page.locator(".datagrid-wrap").filter({ has: page.locator("#populatedTreeGrid") }).locator(".datagrid-view2");
            const hit = id => tree.locator('tr[node-id="' + id + '"] .tree-hit');
            const values = [["first-name", "Before → After"], ["first-count", "1 → 2"], ["second-state", "Pending → Ready"]];
            for (const [id] of values) {
                assert.equal(await tree.locator('tr[node-id="' + id + '"]').isVisible(), false);
            }
            await hit("first").click();
            await hit("second").click();
            const column = await tree.locator('.datagrid-header td[field="value"]').boundingBox();
            assert.ok(column);
            for (const [id, expected] of values) {
                const leaf = tree.locator('tr[node-id="' + id + '"]');
                await leaf.waitFor({state: "visible"});
                const value = leaf.locator('td[field="value"]');
                assert.equal((await value.textContent()).trim(), expected);
                assert.equal(await value.getAttribute("colspan"), "2");
                assert.equal(await leaf.locator('td[field="label"]').getAttribute("colspan"), "2");
                const cell = await value.boundingBox();
                assert.ok(cell && Math.abs(cell.x - column.x) <= 1, id + " aligned to the change column");
            }
            await hit("first").click();
            assert.equal(await tree.locator('tr[node-id="first-name"]').isVisible(), false);
            assert.equal(await tree.locator('tr[node-id="second-state"]').isVisible(), true);
            assert.deepEqual(errors, []);
        });
    }
});
