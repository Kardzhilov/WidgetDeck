import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Builder, By, Key, until } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

// Use Firefox's real New Tab command, not direct navigation to newtab.html.
const driver = await new Builder().forBrowser("firefox")
  .setFirefoxOptions(new firefox.Options().addArguments("-headless").setPreference("browser.newtabpage.enabled", true))
  .setFirefoxService(new firefox.ServiceBuilder().addArguments("--allow-system-access"))
  .build();
const find = css => driver.wait(until.elementLocated(By.css(css)), 10000);
const wait = (fn, message) => driver.wait(fn, 10000, message);
const script = (code, ...args) => driver.executeScript(code, ...args);
const button = async (label, scope = "") =>
  driver.findElement(By.xpath(`${scope}//button[normalize-space(.)="${label}"]`));
const text = async css => (await find(css)).getText();
const cardAlpha = () => script('return getComputedStyle(document.querySelector("[data-widget=\\"lists\\"]")).backgroundColor.match(/(?:\\/|rgba\\(.*,)\\s*([\\d.]+)\\)$/)?.[1] ?? "1"');
const closePanel = async () => (await find(".close-button")).click();
const openWallpapers = async () => (await find(".wallpaper-options > summary")).click();
const imageDirectory = await mkdtemp(path.join(tmpdir(), "newtab-wallpaper-test-"));

async function dragWidget(title, targetId) {
  const handle = await find(`[aria-label="Drag ${title} to reorder"]`);
  const target = await find(`[data-reorder-id="${targetId}"]`);
  // Headless geckodriver stalls native HTML dragging after dragstart.
  assert.ok(await script(`return (async () => {
    const [handle, target] = arguments, dataTransfer = new DataTransfer();
    const fire = (node, type) => node.dispatchEvent(new DragEvent(type, {
      bubbles: true, cancelable: true, dataTransfer
    }));
    fire(handle, "dragstart");
    await new Promise(resolve => requestAnimationFrame(resolve));
    const accepted = !fire(target, "dragover");
    fire(target, "drop");
    fire(handle, "dragend");
    return accepted;
  })();`, handle, target), "The widget row accepts the drag");
}

async function panelReady() {
  const panel = await find("dialog[open]");
  await script("return Promise.all(arguments[0].getAnimations().map(animation => animation.finished)).then(() => true)", panel);
}

async function setColorScheme(value) {
  await driver.setContext("chrome");
  await script('Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", arguments[0])', value);
  await driver.setContext("content");
  await wait(() => script("return matchMedia('(prefers-color-scheme: dark)').matches === arguments[0]", value === 0), "Color scheme updated");
}

async function newTab() {
  const before = await driver.getAllWindowHandles();
  await driver.setContext("chrome");
  await script("window.BrowserCommands.openTab()");
  await driver.setContext("content");
  const handle = await wait(async () => (await driver.getAllWindowHandles()).find(h => !before.includes(h)), "Open a new tab");
  await driver.switchTo().window(handle);
  return handle;
}

try {
  const blank = await driver.getWindowHandle();
  const version = (await driver.getCapabilities()).get("browserVersion");
  const native = await newTab();
  await wait(async () => (await driver.getCurrentUrl()) === "about:newtab", "Native new tab");
  await wait(() => script("return document.readyState !== 'loading' && Boolean(document.body)"), "Native page styles loaded");
  const nativeColors = [];
  const nativeButtons = [];
  for (const scheme of [0, 1]) {
    await setColorScheme(scheme);
    nativeColors.push(await script("return getComputedStyle(document.body).backgroundColor"));
    nativeButtons.push(await script(`const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--button-background-color-primary)";
      document.body.append(probe); const color = getComputedStyle(probe).backgroundColor; probe.remove(); return color;`));
  }
  await driver.close();
  await driver.switchTo().window(blank);
  assert.notEqual(native, blank);
  await driver.installAddon(path.resolve("web-ext-artifacts/widgetdeck-0.1.0.zip"), true);
  const first = await newTab();
  await find("[data-widget]");
  assert.match(await driver.getCurrentUrl(), /^moz-extension:\/\/[^/]+\/newtab\.html$/);
  assert.equal(await driver.getTitle(), "New Tab");
  assert.equal(await script("return browser.runtime.getManifest().name"), "WidgetDeck");
  assert.equal(await script("return browser.runtime.id"), "newtab-plus@kardzhilov.github.io", "Existing add-on identity is preserved");
  const icons = await script(`return Promise.all(Object.entries(browser.runtime.getManifest().icons).map(async ([size, path]) => {
    const image = new Image();
    image.src = browser.runtime.getURL(path);
    await image.decode();
    return { size: Number(size), width: image.naturalWidth, height: image.naturalHeight };
  }));`);
  assert.ok(icons.some(icon => icon.size === 32) && icons.some(icon => icon.size === 64), "Standard and high-resolution add-on icons are available");
  for (const icon of icons) assert.deepEqual([icon.width, icon.height], [icon.size, icon.size], "Add-on icon has the declared dimensions");
  await driver.setContext("chrome");
  assert.equal(await script("return gBrowser.getIcon(gBrowser.selectedTab)"), null, "The New Tab page does not gain a favicon");
  const selectedIcon = await script(`const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    return AddonManager.getAddonByID("newtab-plus@kardzhilov.github.io").then(addon => AddonManager.getPreferredIconURL(addon, 32, window));`);
  assert.match(selectedIcon, /\/icons\/widgetdeck-(32|64|128|512)\.png$/, "Firefox selects the packaged add-on icon");
  await driver.setContext("content");
  assert.deepEqual(await script('return [...document.querySelectorAll("[data-widget]")].map(el => el.dataset.widget)'), ["pictureOfTheDay"]);
  assert.equal((await driver.findElements(By.css("input[type=search][name=q], .top-sites"))).length, 0);

  const gear = await find(".customize-button");
  assert.ok(await script(`const r = arguments[0].getBoundingClientRect();
    return r.top >= 0 && r.top <= 24 && innerWidth - r.right <= 24 &&
      getComputedStyle(arguments[0], "::before").maskImage.includes("settings-");`, gear));
  // A real new tab initially focuses Firefox's address bar, not its document.
  await driver.setContext("chrome");
  await script("window.focus(); window.gBrowser.selectedBrowser.focus()");
  await driver.setContext("content");
  await gear.sendKeys(Key.ENTER);
  await panelReady();
  await script(`return browser.storage.local.set({ lists: {
    selected: "default", lists: [{ id: "default", label: "Checklist", tasks: [] },
      { id: "custom", label: "My list", tasks: [{ id: "saved", value: "Keep this task", completed: true }] }]
  }});`);
  assert.equal((await driver.findElements(By.css('[role="switch"]:checked'))).length, 1);
  const pictureToggle = await find('[aria-labelledby="label-pictureOfTheDay"]');
  await pictureToggle.sendKeys(Key.SPACE);
  await wait(async () => !(await driver.findElements(By.css("[data-widget]"))).length, "An empty page is allowed");
  await pictureToggle.sendKeys(Key.ESCAPE);
  await wait(async () => await script("return document.activeElement === document.querySelector('.customize-button')"), "Escape returns focus to the cog");
  await gear.sendKeys(Key.ENTER);
  await panelReady();
  for (const toggle of await driver.findElements(By.css('dialog [role="switch"]:not(:checked)'))) {
    await toggle.sendKeys(Key.SPACE);
  }
  await wait(async () => (await driver.findElements(By.css("[data-widget]"))).length === 7, "Enable all seven widgets from the panel");
  await closePanel();

  const cardSizes = await script(`return [...document.querySelectorAll('[data-widget]')].map(e => {
    const r = e.getBoundingClientRect(); return [r.width, r.height];
  });`);
  assert.ok(cardSizes.every(size => JSON.stringify(size) === JSON.stringify(cardSizes[0])), "All default cards have exactly the same width and height");
  assert.equal((await driver.findElements(By.css(".widget-menu"))).length, 7);
  assert.equal((await driver.findElements(By.css(".widget-menu[open]"))).length, 0);
  await wait(async () => (await text('.list-select option:checked')) === "Default", "Legacy default list renamed");
  assert.deepEqual(await script('return browser.storage.local.get("lists").then(v => v.lists.lists[1])'),
    { id: "custom", label: "My list", tasks: [{ id: "saved", value: "Keep this task", completed: true }] });

  await script('return browser.storage.local.set({ converter: { prefs: { system: "us", temperature: "f" }, history: [] } })');
  const convertInput = await find('[data-widget="converter"] input[aria-label="Convert"]');
  await convertInput.sendKeys("5 feet in cm");
  await wait(async () => (await text('[data-widget="converter"] output')) === "152.4 cm", "Converter answers as you type");
  await convertInput.sendKeys(Key.ENTER);
  await convertInput.clear();
  await convertInput.sendKeys("5 km");
  await wait(async () => (await text('[data-widget="converter"] output')) === "3.10686 mi", "Converter uses the preferred unit system");
  await convertInput.clear();
  await convertInput.sendKeys("72 F");
  await wait(async () => (await text('[data-widget="converter"] output')) === "72 °F"
    && (await text('[data-widget="converter"] .converter-alternatives li')).includes("22.2222 °C"), "Converter keeps the preferred temperature scale");
  assert.equal(await script(`const body = document.querySelector('[data-widget="converter"] .widget-body');
    return body.scrollHeight - body.clientHeight`), 0, "Converter fits its card without scrolling");
  await convertInput.sendKeys(Key.ESCAPE);
  await wait(async () => (await text('[data-widget="converter"] .converter-history')).includes("5 feet in cm"), "Converter history is saved");

  const clockCard = await find('[data-widget="clocks"]');
  await driver.actions().move({ origin: await find(".customize-button") }).perform();
  assert.equal(await script('return getComputedStyle(document.querySelector(\'[data-widget="clocks"] summary\')).opacity'), "0",
    "The settings trigger is hidden away from the widget");
  await driver.actions().move({ origin: clockCard }).perform();
  const clockMenu = await find('[data-widget="clocks"] .widget-menu-trigger');
  assert.equal(await script("return getComputedStyle(arguments[0]).opacity", clockMenu), "1", "Hover reveals the settings trigger");
  await clockMenu.click();
  assert.ok(await (await find('[data-widget="clocks"] .widget-menu-panel')).isDisplayed());
  assert.equal(await script("return arguments[0].getBoundingClientRect().height", clockCard), cardSizes[0][1], "Opening settings never resizes the card");
  await clockMenu.sendKeys(Key.ESCAPE);
  assert.equal((await driver.findElements(By.css(".widget-menu[open]"))).length, 0);

  await (await find('.timer-value')).click();
  const duration = await find('.timer-editor input');
  await duration.clear();
  await duration.sendKeys("180");
  assert.equal(await duration.getAttribute("value"), "180", "The inline editor accepts minutes");
  await duration.sendKeys(Key.ENTER);
  await wait(async () => (await text('[role="timer"]')) === "180:00", "Inline duration saved");
  assert.ok(await script(`const ring = document.querySelector('.timer-face').getBoundingClientRect();
    const value = document.querySelector('[role=timer]').getBoundingClientRect();
    return value.width <= ring.width && value.height < ring.height / 2 &&
      Math.abs((value.left + value.right) / 2 - (ring.left + ring.right) / 2) < 1 &&
      Math.abs((value.top + value.bottom) / 2 - (ring.top + ring.bottom) / 2) < 1;`), "Timer is a single centered line even at the largest duration");
  await (await find('.timer-value')).click();
  const restoreDuration = await find('.timer-editor input');
  await restoreDuration.clear();
  await restoreDuration.sendKeys("25", Key.ENTER);
  await wait(async () => (await text('[role="timer"]')) === "25:00", "Default focus duration restored");
  await (await button("Break", '//section[@data-widget="focusTimer"]')).click();
  await (await find('.timer-value')).click();
  const breakDuration = await find('.timer-editor input');
  await breakDuration.clear();
  await breakDuration.sendKeys("7", Key.ENTER);
  await wait(async () => (await text('[role="timer"]')) === "07:00", "Break duration edits independently");
  await (await button("Focus", '//section[@data-widget="focusTimer"]')).click();
  await wait(async () => (await text('[role="timer"]')) === "25:00", "Focus duration preserved");

  const task = await find('input[aria-label="Add a task"]');
  await task.sendKeys("Read my notes", Key.ENTER);
  await find(".task-row label");
  await (await button("Start", '//section[@data-widget="focusTimer"]')).click();
  await wait(async () => (await text('[role="timer"]')) < "25:00", "Timer is counting down");
  const second = await newTab();
  assert.match(await text(".task-row label"), /Read my notes/);
  await (await find(".task-row input")).click();
  await (await button("Pause", '//section[@data-widget="focusTimer"]')).click();
  await driver.switchTo().window(first);
  await find(".tasks .task-row input:checked");
  await wait(async () => (await text('[data-widget="focusTimer"]')).includes("Start"), "Timer pause synchronized");

  await (await find(".customize-button")).click();
  await panelReady();
  await (await button("Reorder", "//dialog")).click();
  const reorder = await find('[aria-label="Move Lists up"]');
  assert.equal((await reorder.findElements(By.css("svg path"))).length, 1, "Reorder button contains a real arrow shape");
  await reorder.sendKeys(Key.ENTER);
  await wait(async () => (await script('return document.querySelectorAll("[data-widget]")[2].dataset.widget')) === "lists", "Reorder via keyboard");
  await dragWidget("Lists", "pictureOfTheDay");
  await wait(async () => (await script('return document.querySelector("[data-widget]").dataset.widget')) === "lists", "Drop reorders widgets");
  assert.equal(await script('return browser.storage.local.get("layout").then(v => v.layout.order[0])'), "lists", "Drag order persisted");
  await dragWidget("Lists", "clocks");
  await wait(async () => (await script('return document.querySelectorAll("[data-widget]")[2].dataset.widget')) === "lists", "Drag back to original slot");
  await (await find('[aria-label="Show World clocks as the main widget"]')).click();
  await wait(async () => (await script('return document.querySelector("[data-widget]")?.dataset.widget')) === "clocks", "Main widget leads the grid");
  const mainBox = await script(`const main = document.querySelector("[data-main]").getBoundingClientRect();
    const other = document.querySelector("[data-widget]:not([data-main])").getBoundingClientRect();
    const grid = document.querySelector("[data-main]").parentElement.getBoundingClientRect();
    return { width: main.width, gridWidth: grid.width, ratio: main.height / other.height, tiles: document.querySelectorAll(".clock-tile").length };`);
  assert.ok(Math.abs(mainBox.width - mainBox.gridWidth) < 2, "Main widget spans the row");
  assert.ok(Math.abs(mainBox.ratio - 1.5) < 0.01, "Main widget is 1.5 cards tall");
  assert.ok(mainBox.tiles > 0, "Main clocks show tiles");
  assert.equal(await script('return browser.storage.local.get("layout").then(v => v.layout.main)'), "clocks", "Main widget persisted");
  const clockToggle = await driver.findElement(By.xpath('//dialog//label[contains(., "World clocks")]/input'));
  await clockToggle.sendKeys(Key.SPACE);
  await wait(async () => !(await driver.findElements(By.css('[data-widget="clocks"]'))).length, "Hide clock");
  assert.equal(await script('return browser.storage.local.get("layout").then(v => v.layout.main)'), null, "Hiding the main widget clears it");
  await (await find('[aria-label="Show Converter as the main widget"]')).click();
  await wait(async () => (await script('return document.querySelector("[data-main]")?.dataset.widget')) === "converter", "Converter becomes main");
  assert.equal(await cardAlpha(), "1", "Widgets start fully opaque");
  const panelBackground = await script('return getComputedStyle(document.querySelector("dialog")).backgroundColor');
  await find("#widget-opacity");
  await script(`const slider = document.querySelector("#widget-opacity");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, "90");
    slider.dispatchEvent(new Event("input", { bubbles: true }));`);
  await wait(() => script('return browser.storage.local.get("appearance").then(v => v.appearance?.widgetOpacity === 90)'), "Opacity slider saves");
  await wait(async () => (await cardAlpha()) === "0.9", "Opacity slider makes widget backgrounds translucent");
  assert.equal(await text('output[for="widget-opacity"]'), "90%");
  assert.equal(await script('return browser.storage.local.get("appearance").then(v => v.appearance.widgetOpacity)'), 90, "Opacity persisted");
  assert.equal(await script('return getComputedStyle(document.querySelector("dialog")).backgroundColor'), panelBackground, "Opacity leaves the panel unchanged");
  await closePanel();
  await wait(async () => !(await script('return document.querySelector("dialog")?.open')), "Panel closes");
  const converterInput = await find('[data-widget="converter"] input');
  for (const query of ["1 atm to kPa", "255 in hex", "50 Hz to rad/s"]) {
    await converterInput.clear();
    await converterInput.sendKeys(query, Key.ENTER);
  }
  await converterInput.clear();
  await wait(async () => (await driver.findElements(By.css('[data-widget="converter"] .converter-log li'))).length >= 3, "Main converter lists history above the input");
  const converterMain = await script(`const card = document.querySelector('[data-widget="converter"]');
    const log = card.querySelector(".converter-log"), input = card.querySelector("input").getBoundingClientRect();
    const newest = card.querySelector(".converter-log li").getBoundingClientRect();
    const body = card.querySelector(".widget-body"), aside = card.querySelector(".converter-aside");
    return { newest: card.querySelector(".converter-log-query").textContent, newestAboveInput: newest.bottom <= input.top,
      examples: aside.querySelectorAll("button").length, examplesScroll: getComputedStyle(aside).overflowY, logScroll: getComputedStyle(log).overflowY,
      scroll: body.scrollHeight - body.clientHeight };`);
  assert.equal(converterMain.newest, "50 Hz to rad/s =", "Newest history entry comes first");
  assert.ok(converterMain.newestAboveInput, "History sits above the input");
  assert.equal(converterMain.logScroll, "auto", "History scrolls");
  assert.equal(converterMain.examplesScroll, "auto", "Examples scroll");
  assert.ok(converterMain.examples > 50, "Main converter lists examples of every kind");
  await (await find(".customize-button")).click();
  await panelReady();
  assert.equal(converterMain.scroll, 0, "Main converter fits without scrolling");
  await (await find('[aria-label="Stop showing Converter as the main widget"]')).click();
  await wait(async () => !(await driver.findElements(By.css("[data-main]"))).length, "Converter returns to a normal card");
  await closePanel();
  await wait(async () => !(await script('return document.querySelector("dialog")?.open')), "Panel closes for calculator");
  const calculatorKey = async key => (await find(`[data-widget="calculator"] [data-key="${key}"]`)).click();
  const calculatorInput = await find('[data-widget="calculator"] input');
  const calculatorState = () => script(`const card = document.querySelector('[data-widget="calculator"]');
    return [card.querySelector("input").value, card.querySelector(".calculator-status-text").textContent];`);
  for (const key of ["7", "×", "parenthesis", "8", "+", "2", "parenthesis", "equals"]) await calculatorKey(key);
  assert.deepEqual(await calculatorState(), ["70", "7 × (8 + 2) ="], "Keypad calculates with smart parentheses");
  await calculatorKey("×");
  await calculatorKey("negate");
  await calculatorKey("2");
  assert.deepEqual(await calculatorState(), ["70 × −2", "= −140"], "Operators continue from the answer with a live preview");
  await calculatorInput.sendKeys(Key.ESCAPE);
  await calculatorInput.sendKeys("2^10", Key.ENTER);
  assert.deepEqual(await calculatorState(), ["1024", "2^10 ="], "Keyboard input calculates");
  await calculatorInput.sendKeys("5");
  assert.equal((await calculatorState())[0], "5", "Typing a digit after an answer starts over");
  await calculatorInput.sendKeys(Key.BACK_SPACE);
  assert.equal((await calculatorState())[0], "", "Backspace deletes");
  await calculatorInput.sendKeys("1/0", Key.ENTER);
  assert.deepEqual(await calculatorState(), ["1 ÷ 0", "Can't divide by zero"], "Errors are explained");
  assert.deepEqual(await script('return browser.storage.local.get("calculator").then(v => v.calculator.history.map(item => item.expression))'),
    ["2^10", "7 × (8 + 2)"], "Calculator history persisted, newest first");
  assert.equal(await script(`const card = document.querySelector('[data-widget="calculator"]'), body = card.querySelector(".widget-body");
    return body.scrollHeight - body.clientHeight + Math.max(0, card.querySelector('[data-key="equals"]').getBoundingClientRect().bottom - card.getBoundingClientRect().bottom);`),
  0, "Calculator keypad fits the card");
  await (await find(".customize-button")).click();
  await panelReady();
  await (await find('[aria-label="Show Calculator as the main widget"]')).click();
  await wait(async () => (await driver.findElements(By.css('[data-main][data-widget="calculator"] .calculator-history li'))).length === 2, "Main calculator shows history");
  assert.equal(await script(`const items = document.querySelectorAll(".calculator-history li");
    return items[0].getBoundingClientRect().top > items[1].getBoundingClientRect().top;`), true, "Newest calculation sits at the bottom");
  await (await find('[aria-label="Stop showing Calculator as the main widget"]')).click();
  await wait(async () => !(await driver.findElements(By.css("[data-main]"))).length, "Calculator returns to a normal card");
  await openWallpapers();
  for (const color of ["red", "green"]) {
    const data = await script(`const canvas = document.createElement("canvas");
      canvas.width = 600; canvas.height = 300;
      const ctx = canvas.getContext("2d"); ctx.fillStyle = arguments[0]; ctx.fillRect(0,0,600,300);
      return canvas.toDataURL("image/png").split(",")[1];`, color);
    const filename = path.join(imageDirectory, `${color}.png`);
    await writeFile(filename, Buffer.from(data, "base64"));
    await (await find("#wallpaper-file")).sendKeys(filename);
    await find(`.wallpaper-history-item[data-active="true"] [aria-label="Use ${color}.png"]`);
  }
  await wait(() => script("return document.querySelector('.wallpaper-background > img')?.naturalWidth === 600"), "Landscape wallpaper decoded");
  assert.equal(await script("return getComputedStyle(document.querySelector('.wallpaper-background > img')).objectFit"), "cover", "Existing centered-fill default preserved");
  assert.equal((await driver.findElements(By.css(".wallpaper-focus-grid button"))).length, 9);
  for (const [index, name] of ["top left", "top center", "top right", "center left", "center", "center right", "bottom left", "bottom center", "bottom right"].entries()) {
    await (await find(`[aria-label="Focus ${name}"]`)).click();
    const position = `${index % 3 * 50}% ${Math.floor(index / 3) * 50}%`;
    await wait(() => script("return getComputedStyle(document.querySelector('.wallpaper-background > img')).objectPosition === arguments[0]", position),
      `Focus ${name} anchors cropping`);
    assert.ok(await script(`const image = document.querySelector('.wallpaper-background > img');
      const [x, y] = getComputedStyle(image).transformOrigin.split(' ').map(parseFloat);
      return Math.abs(x - image.clientWidth * arguments[0]) < 0.1 &&
        Math.abs(y - image.clientHeight * arguments[1]) < 0.1;`, index % 3 / 2, Math.floor(index / 3) / 2),
    `Focus ${name} also anchors zoom`);
  }
  const zoom = await find("#wallpaper-zoom");
  await zoom.sendKeys(Key.END);
  await wait(() => script("return document.querySelector('.wallpaper-background > img').style.transform === 'scale(3)'"), "Zoom reaches 300%");
  assert.ok(await script("return document.documentElement.scrollWidth <= innerWidth"), "Zoomed wallpaper is clipped without page overflow");
  const fit = await find("#wallpaper-fit");
  await fit.sendKeys(Key.END, Key.ENTER);
  await wait(() => script(`const image = document.querySelector('.wallpaper-background > img');
    return getComputedStyle(image).objectFit === 'contain' && image.style.transform === 'scale(1)';`), "Fit shows the complete image even with a saved zoom");
  assert.equal(await zoom.isEnabled(), false);
  assert.equal(await zoom.getAttribute("value"), "100", "Fit mode accurately displays 100% zoom");
  assert.equal(await script("return getComputedStyle(document.querySelector('.wallpaper-background')).backgroundColor"), "rgb(0, 0, 0)", "Unused image space is black");
  await fit.sendKeys(Key.HOME, Key.ENTER);
  await wait(() => script("return document.querySelector('.wallpaper-background > img').style.transform === 'scale(3)'"), "Returning to Fill restores zoom");
  await fit.sendKeys(Key.END, Key.ENTER);
  await wait(() => script("return document.querySelector('.wallpaper-background > img').style.objectFit === 'contain'"), "Fit saved before changing wallpapers");
  await (await find('[aria-label="Delete green.png"]')).click();
  await find('.wallpaper-history-item[data-active="true"] [aria-label="Use red.png"]');
  assert.equal(await script("return document.querySelector('.wallpaper-background > img').style.objectFit"), "contain", "Framing applies to every wallpaper");
  await closePanel();
  const originalWindow = await driver.manage().window().getRect();
  await script("document.querySelector('.dashboard').style.visibility = 'hidden'");
  try {
    for (const [width, height] of [[1280, 900], [420, 720]]) {
      await driver.manage().window().setRect({ width, height });
      const pixels = await script(`return (async () => {
        const bytes = Uint8Array.from(atob(arguments[0]), character => character.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const canvas = document.createElement("canvas");
        canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
        const top = [...context.getImageData(Math.floor(image.width / 2), 1, 1, 1).data];
        const bottom = [...context.getImageData(Math.floor(image.width / 2), image.height - 2, 1, 1).data];
        image.close();
        return { top, bottom, overflow: document.documentElement.scrollWidth > innerWidth };
      })();`, await driver.takeScreenshot());
      assert.deepEqual(pixels.top, [0, 0, 0, 255], "Fit paints actual black bars in landscape and portrait windows");
      assert.deepEqual(pixels.bottom, [255, 0, 0, 255], "Bottom-aligned complete image remains visible");
      assert.equal(pixels.overflow, false);
    }
  } finally {
    await script("document.querySelector('.dashboard').style.visibility = ''");
    await driver.manage().window().setRect(originalWindow);
  }
  await script(`return new Promise((resolve, reject) => {
    const request = indexedDB.open("new-tab-plus-wallpapers", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction("library", "readwrite");
      const store = tx.objectStore("library"), get = store.get("state");
      get.onsuccess = () => {
        const state = get.result;
        const entry = state.entries.find(e => e.id === state.activeId);
        Object.assign(entry, { source: "commons", credit: "Smoke-test photographer",
          sourceUrl: "https://commons.wikimedia.org/", license: "CC BY 4.0",
          licenseUrl: "https://creativecommons.org/licenses/by/4.0/" });
        store.put(state, "state");
      };
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => { db.close(); const channel = new BroadcastChannel("new-tab-plus-wallpaper-changes");
        channel.postMessage("changed"); channel.close(); resolve(true); };
    };
  });`);
  const information = await find('[aria-label="Wallpaper information"]');
  assert.equal(await script('return document.querySelector("#wallpaper-credit").matches(":popover-open")'), false);
  assert.equal(await (await find("#wallpaper-credit")).isDisplayed(), false, "Wallpaper title and credit start hidden");
  await information.click();
  await wait(() => script('return document.querySelector("#wallpaper-credit").matches(":popover-open")'), "Information bubble reveals credit");
  assert.match(await text("#wallpaper-credit"), /red.png[\s\S]*Smoke-test photographer/);
  await information.sendKeys(Key.ESCAPE);
  await wait(() => script('return !document.querySelector("#wallpaper-credit").matches(":popover-open")'), "Escape closes information");
  const firstOrder = await script('return [...document.querySelectorAll("[data-widget]")].map(card => card.dataset.widget).join()');
  assert.match(firstOrder, /^calculator,converter,pictureOfTheDay,lists/, "Former main widgets stay first");
  await driver.switchTo().window(second);
  await wait(async () => (await script('return [...document.querySelectorAll("[data-widget]")].map(card => card.dataset.widget).join()')) === firstOrder, "Layout synchronized");
  await wait(async () => (await cardAlpha()) === "0.9", "Opacity synchronized across tabs");
  await find(".wallpaper-background");
  await wait(() => script("return document.querySelector('.wallpaper-background > img')?.style.objectFit === 'contain'"), "Framing synchronized across tabs");
  await driver.navigate().refresh();
  await find(".wallpaper-background > img");
  assert.equal(await script("return document.querySelector('.wallpaper-background > img').style.objectPosition"), "100% 100%", "Focus persists after reload");
  assert.equal(await script("return document.querySelector('.wallpaper-background > img').style.transform"), "scale(1)", "Fit persists after reload");
  await (await find(".customize-button")).click();
  await panelReady();
  await openWallpapers();
  assert.equal(await (await find("#wallpaper-fit")).getAttribute("value"), "contain");
  await (await button("Reset opacity")).click();
  await wait(async () => (await cardAlpha()) === "1", "Reset restores opaque widgets");
  await (await button("Reset framing")).click();
  await wait(() => script(`const image = document.querySelector('.wallpaper-background > img');
    return image.style.objectFit === 'cover' && image.style.objectPosition === '50% 50%' && image.style.transform === 'scale(1)';`), "Reset restores centered fill");
  await (await find('[aria-label="Delete red.png"]')).click();
  await wait(async () => !(await driver.findElements(By.css(".wallpaper-background"))).length, "Last wallpaper removed");
  await closePanel();

  await driver.manage().window().setRect({ width: 420, height: 720 });
  assert.ok(await script("return document.documentElement.scrollWidth <= innerWidth"), "No horizontal page overflow");
  await driver.manage().window().setRect({ width: 1280, height: 900 });
  for (const scheme of [0, 1]) {
    await setColorScheme(scheme);
    assert.equal(await script("return getComputedStyle(document.documentElement).backgroundColor"), nativeColors[scheme]);
    assert.equal(await script('return getComputedStyle(document.querySelector(\'[data-widget="focusTimer"] .timer-body > .actions button\')).backgroundColor'), nativeButtons[scheme]);
  }

  await (await button("Start", '//section[@data-widget="focusTimer"]')).click();
  const beforeClosing = await text('[role="timer"]');
  await driver.close();
  await driver.switchTo().window(first);
  await driver.close();
  await driver.switchTo().window(blank);
  await new Promise(resolve => setTimeout(resolve, 2100));
  await newTab();
  await wait(async () => (await text('[role="timer"]')) < beforeClosing, "Timer elapsed with no new tab open");
  assert.match(await text(".tasks .task-row label"), /Read my notes/);
  assert.ok(await (await find(".tasks .task-row input")).isSelected());
  assert.equal((await driver.findElements(By.css('[data-widget="clocks"]'))).length, 0);
  console.log(`Firefox ${version}: equal cards, widget menus, converter, calculator, timer editing, list migration, reordering, wallpaper info, nine-point framing, zoom, black-bar pixels in landscape/portrait, cross-tab/reload persistence and native light/dark colors passed.`);
} finally {
  await driver.quit();
  await rm(imageDirectory, { recursive: true, force: true });
}
