const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const PAGE_URL = "https://redef.com/new-subscription";
const SIGNUP_API_PATH = "/v1/newsletter/signup";
const CONFIRM_TEXT = "Thanks for signing up. Please check your email for a confirmation link";

function loadCookiesTxt(filePath, targetHost) {
  if (!fs.existsSync(filePath)) return [];
  const cookies = [];

  for (let line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
    else if (line.startsWith("#")) continue;

    const parts = line.split("\t");
    if (parts.length < 7) continue;

    const rawDomain = parts[0].trim();
    const cleanDomain = rawDomain.replace(/^\./, "");
    if (targetHost !== cleanDomain && !targetHost.endsWith("." + cleanDomain)) {
      continue;
    }

    const expiresNum = Number(parts[4]);
    const cookie = {
      name: parts[5],
      value: parts.slice(6).join("\t"),
      domain: rawDomain,
      path: parts[2] || "/",
      secure: parts[3].toUpperCase() === "TRUE",
    };

    if (Number.isFinite(expiresNum) && expiresNum > 0) {
      cookie.expires = expiresNum;
    }

    cookies.push(cookie);
  }

  return cookies;
}

async function isRecaptchaSolved(formLocator) {
  return formLocator.evaluate((form) => {
    const textareas = Array.from(
      form.querySelectorAll(
        'textarea[name="g-recaptcha-response"], textarea[id*="g-recaptcha-response"]'
      )
    );
    if (textareas.some((el) => typeof el.value === "string" && el.value.trim().length > 0)) {
      return true;
    }

    try {
      if (window.grecaptcha && typeof window.grecaptcha.getResponse === "function") {
        const token = window.grecaptcha.getResponse();
        if (typeof token === "string" && token.trim().length > 0) return true;
      }
    } catch {
      // Ignore if restricted
    }

    try {
      if (
        window.grecaptcha &&
        window.grecaptcha.enterprise &&
        typeof window.grecaptcha.enterprise.getResponse === "function"
      ) {
        const token = window.grecaptcha.enterprise.getResponse();
        if (typeof token === "string" && token.trim().length > 0) return true;
      }
    } catch {
      // Ignore if restricted
    }

    return false;
  });
}

async function ensureRecaptchaOrRemind(
  page,
  form,
  email,
  slot,
  timeoutMs = 5 * 60 * 1000,
  waitForSolve = false
) {
  const solvedInitially = await isRecaptchaSolved(form);
  if (solvedInitially) {
    console.log(`[Slot ${slot}] (${email}) reCAPTCHA token detected.`);
    return true;
  }

  console.log(
    `[Slot ${slot}] (${email}) Reminder: reCAPTCHA is not solved yet in #manage-subscriptions. Complete it in Chrome.`
  );

  if (!waitForSolve) {
    return false;
  }

  const start = Date.now();
  let lastReminder = start;

  while (Date.now() - start < timeoutMs) {
    if (await isRecaptchaSolved(form)) {
      console.log(`[Slot ${slot}] (${email}) reCAPTCHA solved; proceeding to submit.`);
      return true;
    }

    if (Date.now() - lastReminder >= 15000) {
      console.log(`[Slot ${slot}] (${email}) Still waiting for reCAPTCHA solve in Chrome...`);
      lastReminder = Date.now();
    }

    await page.waitForTimeout(500);
  }

  console.log(
    `[Slot ${slot}] (${email}) Timed out waiting for reCAPTCHA token; clicking submit anyway.`
  );
  return false;
}

async function RedefNewSubscriptionRunner(email, slot = 0, options = {}) {
  const {
    seedCookiesOnce = true,
    challengeTimeoutMs = 5 * 60 * 1000,
    cookiesFile = "./redefCookies.txt",
    waitForRecaptchaBeforeClick = false,
    topics = {
      media: true,
      fashion: true,
      sports: true,
      music: true,
      tech: true,
    },
  } = options;

  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-redef-${slot}`);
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
      const cookies = loadCookiesTxt(cookiesPath, "redef.com");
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

    const form = page.locator("#manage-subscriptions");
    const emailInput = page.locator("#js-email");

    try {
      await emailInput.waitFor({ state: "visible", timeout: 8000 });
    } catch {
      console.log(
        `[Slot ${slot}] Form/challenge loading for ${email}. Complete any prompt in Chrome...`
      );
      await emailInput.waitFor({ state: "visible", timeout: challengeTimeoutMs });
    }

    await emailInput.click();
    await emailInput.fill(email);

    for (const [topic, desired] of Object.entries(topics)) {
      const checkbox = page.locator(`#toggle_${topic}_modal`);
      if ((await checkbox.count()) === 0) continue;

      const wantChecked = desired === true || desired === "on";
      const isChecked = await checkbox.isChecked().catch(() => false);

      if (isChecked !== wantChecked) {
        const label = page.locator(`label[for="toggle_${topic}_modal"]`);
        if ((await label.count()) > 0 && (await label.isVisible().catch(() => false))) {
          await label.click().catch(() => {});
        } else {
          await checkbox.setChecked(wantChecked, { force: true }).catch(() => {});
        }
      }
    }

    const submitBtn = form.locator('button.js-submit[type="submit"]').first();
    await submitBtn.waitFor({ state: "visible", timeout: 10000 });

    await ensureRecaptchaOrRemind(
      page,
      form,
      email,
      slot,
      challengeTimeoutMs,
      waitForRecaptchaBeforeClick
    );

    const signupResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes(SIGNUP_API_PATH) && res.request().method() === "POST",
      { timeout: challengeTimeoutMs }
    );
    void signupResponsePromise.catch(() => {});

    await submitBtn.click();
    console.log(
      `[Slot ${slot}] Submitted #manage-subscriptions for ${email}. Complete reCAPTCHA in Chrome if prompted...`
    );

    const response = await signupResponsePromise;
    const status = response.status();
    const rawBody = await response.text().catch(() => "");

    console.log(`[Slot ${slot}] (${email}) Signup API status: ${status}`);
    if (rawBody) {
      console.log(`[Slot ${slot}] (${email}) API body: ${rawBody}`);
    }

    // Wait up to 15s for the exact confirmation string on the page
    let confirmedOnPage = false;
    try {
      await page.waitForFunction(
        (expected) => {
          const text = document.body ? document.body.innerText : "";
          return text.toLowerCase().includes(expected.toLowerCase());
        },
        CONFIRM_TEXT,
        { timeout: 15000 }
      );
      confirmedOnPage = true;
    } catch {
      // Fallback to checking API response, .js-thanks, alerts, or returning email text
    }

    const thanksVisible = await form
      .locator(".js-thanks")
      .isVisible()
      .catch(() => false);
    const alertText = (
      await form.locator(".js-alert-content").innerText().catch(() => "")
    ).trim();
    const uiText = await page.locator("body").innerText().catch(() => "");

    if (
      confirmedOnPage ||
      uiText.toLowerCase().includes(CONFIRM_TEXT.toLowerCase()) ||
      rawBody.toLowerCase().includes(CONFIRM_TEXT.toLowerCase())
    ) {
      console.log(`[Slot ${slot}] (${email}) Confirmed: ${CONFIRM_TEXT}`);
    } else if (thanksVisible) {
      console.log(`[Slot ${slot}] (${email}) Confirmed via .js-thanks element.`);
    } else if (alertText) {
      console.log(`[Slot ${slot}] (${email}) Form alert: ${alertText}`);
    } else if (uiText.toLowerCase().includes("we found your email address")) {
      console.log(`[Slot ${slot}] (${email}) Returning email detected on page.`);
    } else {
      console.log(`[Slot ${slot}] (${email}) Expected confirmation text not seen yet.`);
    }

    await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  } catch (err) {
    console.error(`[Slot ${slot}] RedefNewSubscriptionRunner error for ${email}:`, err);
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

async function runRedefSubscription(email, slot = 0, options = {}) {
  const {
    nameofnewsletter = "Redef Newsletter",
    topics = {
      media: true,
      fashion: true,
      sports: true,
      music: true,
      tech: true,
    },
  } = options;

  const selectedTopics = Object.entries(topics)
    .filter(([, enabled]) => enabled === true || enabled === "on")
    .map(([topic]) => topic)
    .join(", ");

  const resolvedNewsletterName = selectedTopics
    ? `${nameofnewsletter} (${selectedTopics})`
    : nameofnewsletter;

  const logs = [];
  const origLog = console.log;

  console.log = (...args) => {
    const line = args.join(" ");
    logs.push(line);
    origLog(...args);
  };

  try {
    await RedefNewSubscriptionRunner(email, slot, options);

    const confirmedLine = logs.find((l) => l.includes(`Confirmed: ${CONFIRM_TEXT}`));
    if (confirmedLine) {
      return buildStandardResponse({
        email,
        status: "success",
        message: CONFIRM_TEXT,
        nameofnewsletter: resolvedNewsletterName,
      });
    }

    const thanksLine = logs.find((l) => l.includes("Confirmed via .js-thanks element."));
    if (thanksLine) {
      return buildStandardResponse({
        email,
        status: "success",
        message: CONFIRM_TEXT,
        nameofnewsletter: resolvedNewsletterName,
      });
    }

    const alertLine = logs.find((l) => l.includes("Form alert:"));
    if (alertLine) {
      const msg = alertLine.split("Form alert:")[1]?.trim() || "Form alert";
      return buildStandardResponse({
        email,
        status: "error",
        message: msg,
        nameofnewsletter: resolvedNewsletterName,
      });
    }

    const returningLine = logs.find((l) =>
      l.includes("Returning email detected on page.")
    );
    if (returningLine) {
      return buildStandardResponse({
        email,
        status: "error",
        message: "Returning email detected on page.",
        nameofnewsletter: resolvedNewsletterName,
      });
    }

    const apiBodyLine = logs.find((l) => l.includes("API body:"));
    const fallbackMessage = apiBodyLine
      ? apiBodyLine.split("API body:")[1]?.trim() || "Expected confirmation text not seen yet."
      : "Expected confirmation text not seen yet.";

    return buildStandardResponse({
      email,
      status: "error",
      message: fallbackMessage,
      nameofnewsletter: resolvedNewsletterName,
    });
  } catch (err) {
    return buildStandardResponse({
      email,
      status: "error",
      message: err && err.message ? err.message : String(err),
      nameofnewsletter: resolvedNewsletterName,
    });
  } finally {
    console.log = origLog;
  }
}

module.exports = RedefNewSubscriptionRunner;
module.exports.RedefNewSubscriptionRunner = RedefNewSubscriptionRunner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runRedefSubscription = runRedefSubscription;