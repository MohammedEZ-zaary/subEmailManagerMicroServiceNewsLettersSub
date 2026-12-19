const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const PAGE_URL = "https://www.aljazeera.com/newsletters";
const CONFIRM_TEXT = "Please check your email to confirm your subscription";

function loadCookiesTxt(filePath, host) {
  if (!fs.existsSync(filePath)) return [];
  const cookies = [];
  for (let line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
    else if (line.startsWith("#")) continue;

    const p = line.split("\t");
    if (p.length < 7) continue;
    const domain = p[0].replace(/^\./, "");
    if (host !== domain && !host.endsWith("." + domain)) continue;

    cookies.push({
      name: p[5],
      value: p.slice(6).join("\t"),
      domain: p[0],
      path: p[2],
      secure: p[3].toUpperCase() === "TRUE",
      expires: Number(p[4]) || -1,
    });
  }
  return cookies;
}

function normalizeText(str) {
  return String(str || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function isCardSelected(cardLocator) {
  const control = cardLocator.locator("button.selectable-content-card__content-control").first();
  const controlText = normalizeText(await control.innerText().catch(() => ""));
  const ariaPressed = await control.getAttribute("aria-pressed").catch(() => null);
  const className = (await cardLocator.getAttribute("class").catch(() => "")) || "";

  return (
    ariaPressed === "true" ||
    controlText.includes("selected") ||
    /\bselected\b/i.test(className)
  );
}

async function selectAllNewsletters(page, email, slot) {
  // 1. Try clicking a dedicated "Select All" button/label/link if present
  const selectAllCandidate = page
    .locator(
      'button:has-text("Select All"), a:has-text("Select All"), label:has-text("Select All"), [aria-label*="select all" i]'
    )
    .filter({ hasNotText: /deselect|unselect/i })
    .first();

  if ((await selectAllCandidate.count()) > 0 && (await selectAllCandidate.isVisible().catch(() => false))) {
    await selectAllCandidate.scrollIntoViewIfNeeded().catch(() => {});
    await selectAllCandidate.click({ timeout: 5000 }).catch(() => {});
    console.log(`[Slot ${slot}] (${email}) Clicked "Select All".`);
    await page.waitForTimeout(300);
  }

  // 2. Ensure every newsletter card ends up selected (handles pages without a Select All button)
  const cards = page.locator("ul.selectable-content-list li.selectable-content-card");
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if (!(await isCardSelected(card))) {
      const btn = card.locator("button.selectable-content-card__content-control").first();
      await btn.scrollIntoViewIfNeeded().catch(() => {});
      await btn.click({ timeout: 5000 }).catch(() => {});
      const title = (
        await card.locator(".selectable-content-card__content-title").innerText().catch(() => "")
      ).trim();
      console.log(`[Slot ${slot}] (${email}) Selected "${title || `card #${i + 1}`}".`);
    }
  }
}

async function clickCaptchaCheckboxIfPresent(page, email, slot) {
  const checkboxSelectors = [
    ".recaptcha-checkbox-border",
    "#recaptcha-anchor",
    '[role="checkbox"]',
    'input[type="checkbox"]',
  ];

  for (let attempt = 0; attempt < 10; attempt++) {
    for (const frame of page.frames()) {
      for (const selector of checkboxSelectors) {
        const box = frame.locator(selector).first();
        const visible = await box.isVisible().catch(() => false);
        if (!visible) continue;

        const ariaChecked = await box.getAttribute("aria-checked").catch(() => null);
        const isChecked = await box.isChecked().catch(() => false);
        if (ariaChecked === "true" || isChecked) {
          return true;
        }

        await box.scrollIntoViewIfNeeded().catch(() => {});
        await box.click({ timeout: 5000 }).catch(() => {});
        console.log(
          `[Slot ${slot}] (${email}) Clicked CAPTCHA checkbox. Solve any challenge in Chrome...`
        );
        return true;
      }
    }

    await page.waitForTimeout(400);
  }

  return false;
}

async function AlJazeeraRunner(email, slot = 0, options = {}) {
  const {
    seedCookiesOnce = true,
    challengeTimeoutMs = 5 * 60 * 1000,
    cookiesFile = "./aljazeeraCookies.txt",
    selectAll = true,
  } = options;

  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-aljazeera-${slot}`);
  const markerPath = path.join(userDataDir, ".cookies-seeded");
  let context;

  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chrome",
      headless: false,
      viewport: null,
      ignoreDefaultArgs: ["--enable-automation"],
      args: ["--disable-blink-features=AutomationControlled"],
    });

    const cookiesPath = path.join(__dirname, cookiesFile);
    const shouldSeed = !seedCookiesOnce || !fs.existsSync(markerPath);

    if (shouldSeed) {
      const cookies = loadCookiesTxt(cookiesPath, "aljazeera.com");
      if (cookies.length) {
        await context.addCookies(cookies);
        fs.writeFileSync(markerPath, new Date().toISOString(), "utf8");
      }
      console.log(`[Slot ${slot}] Seeded ${cookies.length} cookies for ${email}`);
    } else {
      console.log(`[Slot ${slot}] Reusing existing profile cookies for ${email}`);
    }

    const page = context.pages()[0] || (await context.newPage());
    await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });

    const emailInput = page.locator("#newsletters-email");

    try {
      await emailInput.waitFor({ state: "visible", timeout: 8000 });
    } catch {
      console.log(
        `[Slot ${slot}] Form/challenge loading for ${email}. Complete any prompt in Chrome...`
      );
      await emailInput.waitFor({ state: "visible", timeout: challengeTimeoutMs });
    }

    if (selectAll) {
      await selectAllNewsletters(page, email, slot);
    }

    await emailInput.click();
    await emailInput.fill(email);

    const submitBtn = page.locator("#subscribe-newsletter");
    await submitBtn.waitFor({ state: "visible", timeout: 10000 });

    await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
    await submitBtn.click();
    console.log(`[Slot ${slot}] Clicked #subscribe-newsletter for ${email}.`);

    await clickCaptchaCheckboxIfPresent(page, email, slot);

    const normalizedExpected = normalizeText(CONFIRM_TEXT);
    let confirmedOnPage = false;

    try {
      await page.waitForFunction(
        (expectedNorm) => {
          const raw = document.body ? document.body.innerText : "";
          const norm = raw
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();
          return (
            errorNorms.some((err) => norm.includes(err)) ||
            norm.includes(expectedNorm)
          );
        },
        {
          expectedNorm: normalizedExpected,
          errorNorms: ["please enter a valid email address"],
        },
        { timeout: challengeTimeoutMs }
      );
      confirmedOnPage = true;
    } catch {
      // Fallback check below
    }

   const uiText = await page.locator("body").innerText().catch(() => "");
    const normUiText = normalizeText(uiText);
    const errorText = (await page.locator(".error-message").innerText().catch(() => "")).trim();
    const invalidEmailMatch = normUiText.includes("please enter a valid email address");

if (invalidEmailMatch) {
      console.log(`[Slot ${slot}] (${email}) Page error: Please enter a valid email address.`);
    } else if (errorText) {
      console.log(`[Slot ${slot}] (${email}) Page error: ${errorText}`);
    } else if (normUiText.includes(normalizedExpected)) {
      console.log(`[Slot ${slot}] (${email}) Confirmed: ${CONFIRM_TEXT}`);
    } else {
      console.log(`[Slot ${slot}] (${email}) Expected confirmation text not seen yet.`);
    }
    await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  } catch (err) {
    console.error(`[Slot ${slot}] AlJazeeraRunner error for ${email}:`, err);
    throw err;
  } finally {
    if (context) await context.close();
  }
}

function buildStandardResponse({ email, status, message, nameofnewsletter }) {
  return {
    email: String(email || ""),
    status: status === "success" ? "success" : "error",
    message: String(message || ""),
    nameofnewsletter: String(nameofnewsletter || ""),
  };
}

async function runAlJazeeraSubscription(email, slot = 0, options = {}) {
  const { nameofnewsletter = options.selectAll === false ? "" : "All Newsletters" } = options;
  const logs = [];
  const origLog = console.log;

  console.log = (...args) => {
    const line = args.join(" ");
    logs.push(line);
    origLog(...args);
  };

  try {
    await AlJazeeraRunner(email, slot, options);

    const confirmedLine = logs.find((l) => l.includes(`Confirmed: ${CONFIRM_TEXT}`));
    
    if (confirmedLine) {
      return buildStandardResponse({
        email,
        status: "success",
        message: CONFIRM_TEXT,
        nameofnewsletter,
      });
    }

    const errorLine = logs.find((l) => l.includes("Page error:"));
    if (errorLine) {
      const msg = errorLine.split("Page error:")[1]?.trim() || "Page error";
      return buildStandardResponse({
        email,
        status: "error",
        message: msg,
        nameofnewsletter,
      });
    }

    return buildStandardResponse({
      email,
      status: "error",
      message: "Expected confirmation text not seen yet.",
      nameofnewsletter,
    });
  } catch (err) {
    return buildStandardResponse({
      email,
      status: "error",
      message: err && err.message ? err.message : String(err),
      nameofnewsletter,
    });
  } finally {
    console.log = origLog;
  }
}

// Example usage:
// AlJazeeraRunner("mohamedzaariy@gmail.com", 1, { selectAll: true }).catch((err) => {
//   console.error("AlJazeeraRunner error:", err);
// });

module.exports = AlJazeeraRunner;
module.exports.AlJazeeraRunner = AlJazeeraRunner;
module.exports.runAlJazeeraSubscription = runAlJazeeraSubscription;
module.exports.buildStandardResponse = buildStandardResponse;