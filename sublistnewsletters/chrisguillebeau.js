/**
 * Chris Guillebeau (ConvertKit landing page 404605) newsletter subscribe automation.
 *
 * Target page : https://chrisguillebeau.com/email-newsletter
 * Form action  : https://app.convertkit.com/landing_pages/404605/subscribe
 * Expected text: "Awesome – thanks for signing up!"
 *
 * If a CAPTCHA (reCAPTCHA / Cloudflare Turnstile / hCaptcha) shows up, the script
 * does NOT try to solve or click it: it waits for YOU to solve it in the Chrome
 * window, then continues on its own—unless "Rate limit exceeded" appears.
 *
 * Usage:
 *   node chrisguillebeau-runner.js you@example.com
 *   node chrisguillebeau-runner.js you@example.com 2
 */

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const firstNames = [
  "Liam", "Noah", "Oliver", "Elijah", "Lucas", "Mason", "Logan", "Ethan",
  "Aiden", "Mateo", "Sofia", "Mia", "Amelia", "Harper", "Evelyn", "Luna",
  "Camila", "Aria", "Nora", "Chloe"
];

function getRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const PAGE_URL = "https://chrisguillebeau.com/email-newsletter";

const SUCCESS_TEXT = "Awesome – thanks for signing up!";
const SUCCESS_ALTS = [
  "awesome - thanks for signing up!",
  "awesome – thanks for signing up",
  "awesome - thanks for signing up",
  "thanks for signing up",
  "thank you for signing up",
  "check your inbox",
  "confirm your subscription",
];

const ERROR_TEXTS = [
  "there was an error submitting your subscription. please try again.",
  "oops, something went wrong.",
  "something went wrong",
  "invalid email",
  "please enter a valid email",
];

const RATE_LIMIT_TEXT = "Rate limit exceeded";

const FIRST_NAME_SELECTORS = [
  'form#ck_subscribe_form input[name="first_name"]',
  '#ck_firstNameField',
  'input[name="first_name"]',
];

const EMAIL_SELECTORS = [
  'form#ck_subscribe_form input[type="email"][name="email"]',
  '#ck_emailField',
  'form#ck_subscribe_form input[name="email"]',
  'input[type="email"]',
];

const COURSE_OPTIN_SELECTORS = [
  'form#ck_subscribe_form input[type="checkbox"][name="course_opted"]',
  '#optIn',
];

const SUBMIT_SELECTORS = [
  'form#ck_subscribe_form button#ck_subscribe_button',
  '#ck_subscribe_button',
  'form#ck_subscribe_form button[type="submit"]',
  'form#ck_subscribe_form .ck_subscribe_button',
];

// Exclude passive .grecaptcha-badge / div.g-recaptcha so invisible reCAPTCHA does
// not block clicking Subscribe before execution.
const WIDGET_SELECTORS = [
  'iframe[src*="recaptcha/api2/bframe"]',
  'iframe[src*="recaptcha/enterprise/bframe"]',
  "#recaptcha-anchor",
  'iframe[src*="challenges.cloudflare.com"]',
  ".cf-turnstile",
  'iframe[src*="hcaptcha.com"]',
  "div.h-captcha",
];

const TOKEN_SELECTORS = [
  'textarea[name="g-recaptcha-response"]',
  'input[name="g-recaptcha-response"]',
  'textarea[name="cf-turnstile-response"]',
  'input[name="cf-turnstile-response"]',
  'textarea[name="h-captcha-response"]',
  'input[name="h-captcha-response"]',
];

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
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const RATE_LIMIT_NORM = normalizeText(RATE_LIMIT_TEXT);
const SUCCESS_NORM = normalizeText(SUCCESS_TEXT);
const SUCCESS_ALT_NORMS = SUCCESS_ALTS.map(normalizeText);
const ERROR_NORMS = ERROR_TEXTS.map(normalizeText);

function isNewPhrase(needle, norm, baselineNorm) {
  return norm.includes(needle) && !baselineNorm.includes(needle);
}

async function hasVisibleErrorBanner(page) {
  return page
    .evaluate(() => {
      const errEl = document.querySelector("#ck_error_msg");
      if (!errEl) return null;
      const style = window.getComputedStyle(errEl);
      const hidden =
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity) === 0;
      if (hidden) return null;
      const text = (errEl.innerText || errEl.textContent || "").trim();
      return text || "There was an error submitting your subscription. Please try again.";
    })
    .catch(() => null);
}

function classifyPageText(norm, baselineNorm, htmlNorm = "", visibleError = null) {
  if (norm.includes(RATE_LIMIT_NORM) || htmlNorm.includes(RATE_LIMIT_NORM)) {
    return { reason: "rate_limited", message: RATE_LIMIT_TEXT };
  }
  if (visibleError) {
    return { reason: "error", message: visibleError };
  }
  const errMatch = ERROR_NORMS.find((needle) => isNewPhrase(needle, norm, baselineNorm));
  if (errMatch) {
    return { reason: "error", message: errMatch };
  }
  if (isNewPhrase(SUCCESS_NORM, norm, baselineNorm)) {
    return { reason: "subscribed", message: SUCCESS_TEXT };
  }
  const alt = SUCCESS_ALT_NORMS.find((needle) => isNewPhrase(needle, norm, baselineNorm));
  if (alt) {
    return { reason: "subscribed", message: alt };
  }
  return null;
}

async function safeInnerText(page) {
  return page
    .evaluate(() => (document.body ? document.body.innerText : ""))
    .catch(() => "");
}

async function safeHtml(page) {
  return page.content().catch(() => "");
}

async function hasRateLimit(page) {
  const [bodyText, html] = await Promise.all([safeInnerText(page), safeHtml(page)]);
  return (
    normalizeText(bodyText).includes(RATE_LIMIT_NORM) ||
    normalizeText(html).includes(RATE_LIMIT_NORM)
  );
}

async function pickFirstMatching(root, selectors) {
  for (const selector of selectors) {
    const locator = root.locator(selector).first();
    const found = await locator.count().catch(() => 0);
    if (found > 0) {
      return locator;
    }
  }
  return null;
}

async function pickVisible(root, selectors) {
  for (const selector of selectors) {
    const locator = root.locator(selector).first();
    const found = await locator.count().catch(() => 0);
    if (found > 0 && (await locator.isVisible().catch(() => false))) {
      return locator;
    }
  }
  return null;
}

function challengeKind(selector) {
  if (/recaptcha|g-recaptcha/.test(selector)) return "reCAPTCHA";
  if (/hcaptcha|h-captcha/.test(selector)) return "hCaptcha";
  if (/cloudflare|turnstile/.test(selector)) return "Cloudflare Turnstile";
  return "CAPTCHA";
}

async function detectChallenge(page) {
  let present = false;
  let kind = null;
  const frames = page.frames();

  for (const selector of WIDGET_SELECTORS) {
    for (const frame of frames) {
      const locator = frame.locator(selector).first();
      const found = await locator.count().catch(() => 0);
      if (found > 0 && (await locator.isVisible().catch(() => false))) {
        present = true;
        kind = challengeKind(selector);
        break;
      }
    }
    if (present) break;
  }

  let tokenFilled = false;
  for (const selector of TOKEN_SELECTORS) {
    for (const frame of frames) {
      const field = frame.locator(selector).first();
      if ((await field.count().catch(() => 0)) === 0) continue;
      present = true;
      if (!kind) kind = challengeKind(selector);
      const value = await field.inputValue().catch(() => "");
      if (value && value.trim()) {
        tokenFilled = true;
        break;
      }
    }
    if (tokenFilled) break;
  }

  if (!tokenFilled) {
    for (const frame of frames) {
      const checked = await frame
        .locator('#recaptcha-anchor[aria-checked="true"]')
        .count()
        .catch(() => 0);
      if (checked > 0) {
        present = true;
        tokenFilled = true;
        if (!kind) kind = "reCAPTCHA";
        break;
      }
    }
  }

  return { present, kind, solved: present && tokenFilled };
}

async function ensureCourseOptIn(page, email, slot) {
  const optIn = await pickFirstMatching(page, COURSE_OPTIN_SELECTORS);
  if (!optIn) return false;
  if (await optIn.isChecked().catch(() => false)) return true;

  await optIn.check({ force: true, timeout: 5000 }).catch(() => {});
  const checked = await optIn.isChecked().catch(() => false);
  console.log(`[Slot ${slot}] (${email}) Course opt-in checkbox checked=${checked}`);
  return checked;
}

async function waitForHumanChallenge(page, email, slot, opts = {}) {
  const {
    timeoutMs = 10 * 60 * 1000,
    label = "on the page",
    watchOutcome = false,
    baselineNorm = "",
  } = opts;

  if (await hasRateLimit(page)) {
    console.log(`[Slot ${slot}] (${email}) "${RATE_LIMIT_TEXT}" detected (${label}); stopping wait.`);
    return {
      present: false,
      solved: false,
      timedOut: false,
      kind: null,
      outcome: {
        ok: false,
        reason: "rate_limited",
        message: RATE_LIMIT_TEXT,
        html: await safeHtml(page),
      },
    };
  }

  const info = await detectChallenge(page);
  if (!info.present) {
    return { present: false, solved: false, timedOut: false, kind: null, outcome: null };
  }

  if (info.solved) {
    console.log(`[Slot ${slot}] (${email}) ${info.kind} already solved; continuing.`);
    return { present: true, solved: true, timedOut: false, kind: info.kind, outcome: null };
  }

  console.log("");
  console.log("==========================================================================");
  console.log(`[Slot ${slot}] (${email}) CAPTCHA DETECTED: ${info.kind} (${label})`);
  console.log("  >>> Solve it in the Chrome window. The script is waiting for you. <<<");
  console.log(`  Give up after ${Math.round(timeoutMs / 1000 / 60)} minute(s).`);
  console.log("==========================================================================");
  console.log("");

  const startedAt = Date.now();
  let lastReportMs = 0;

  while (Date.now() - startedAt < timeoutMs) {
    const [bodyText, html, visibleError] = await Promise.all([
      safeInnerText(page),
      safeHtml(page),
      hasVisibleErrorBanner(page),
    ]);
    const norm = normalizeText(bodyText);
    const htmlNorm = normalizeText(html);

    if (norm.includes(RATE_LIMIT_NORM) || htmlNorm.includes(RATE_LIMIT_NORM)) {
      console.log(`[Slot ${slot}] (${email}) "${RATE_LIMIT_TEXT}" detected while waiting; aborting.`);
      return {
        present: true,
        solved: false,
        timedOut: false,
        kind: info.kind,
        outcome: { ok: false, reason: "rate_limited", message: RATE_LIMIT_TEXT, html },
      };
    }

    if (watchOutcome) {
      const result = classifyPageText(norm, baselineNorm, htmlNorm, visibleError);
      if (result) {
        return {
          present: true,
          solved: true,
          timedOut: false,
          kind: info.kind,
          outcome: {
            ok: result.reason === "subscribed",
            ...result,
            html,
          },
        };
      }
    }

    const current = await detectChallenge(page);
    if (current.solved) {
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      console.log(`[Slot ${slot}] (${email}) CAPTCHA solved after ${seconds}s. Continuing.`);
      return {
        present: true,
        solved: true,
        timedOut: false,
        kind: current.kind || info.kind,
        outcome: null,
      };
    }

    if (Date.now() - startedAt - lastReportMs > 15000) {
      lastReportMs = Date.now() - startedAt;
      console.log(
        `[Slot ${slot}] (${email}) Still waiting for you to solve the CAPTCHA... (${Math.round(
          lastReportMs / 1000
        )}s)`
      );
    }

    await page.waitForTimeout(500);
  }

  return { present: true, solved: false, timedOut: true, kind: info.kind, outcome: null };
}

async function waitForOutcome(page, baselineNorm, timeoutMs, email, slot, opts = {}) {
  const { quiet = false } = opts;
  const startedAt = Date.now();
  let hinted = false;

  while (Date.now() - startedAt < timeoutMs) {
    const [body, html, visibleError] = await Promise.all([
      safeInnerText(page),
      safeHtml(page),
      hasVisibleErrorBanner(page),
    ]);
    const norm = normalizeText(body);
    const htmlNorm = normalizeText(html);

    const result = classifyPageText(norm, baselineNorm, htmlNorm, visibleError);
    if (result) {
      return {
        ok: result.reason === "subscribed",
        reason: result.reason,
        message: result.message,
        html,
      };
    }

    if (!quiet && !hinted && Date.now() - startedAt > 15000) {
      hinted = true;
      console.log(
        `[Slot ${slot}] (${email}) Still waiting for "${SUCCESS_TEXT}". If a challenge is visible, solve it now...`
      );
    }

    await page.waitForTimeout(250);
  }

  return {
    ok: false,
    reason: "timeout",
    message: `"${SUCCESS_TEXT}" not seen within ${Math.round(timeoutMs / 1000)}s`,
    html: await safeHtml(page),
  };
}

async function finalizeOutcome(page, outcome, { slot, email, snapshotHtml, keepOpenMs }) {
  if (snapshotHtml) {
    const outPath = path.join(__dirname, "screenShots", `last-run-chrisguillebeau-slot-${slot}.html`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, outcome.html || "", "utf8");
    console.log(`[Slot ${slot}] (${email}) Saved page snapshot to ${outPath}`);
  }

  if (outcome.ok) {
    console.log(`[Slot ${slot}] (${email}) Confirmed: ${outcome.message}`);
  } else if (outcome.reason === "rate_limited") {
    console.log(`[Slot ${slot}] (${email}) Rate limit hit: ${outcome.message}`);
  } else {
    console.log(`[Slot ${slot}] (${email}) Not subscribed (${outcome.reason}): ${outcome.message}`);
  }

  if (keepOpenMs > 0) {
    await page.waitForTimeout(keepOpenMs).catch(() => {});
  }
  return outcome;
}

async function ChrisGuillebeauRunner(email, slot = 0, options = {}) {
  const {
    headless = false,
    firstName = getRandomItem(firstNames),
    includeCourseOptIn = true,
    challengeTimeoutMs = 10 * 60 * 1000,
    resultTimeoutMs = 5 * 60 * 1000,
    cookiesFile = "./beehiivCookies.txt",
    seedCookies = true,
    snapshotHtml = false,
    resubmitAfterChallenge = true,
    url = PAGE_URL,
    keepOpenMs = 1500,
    closeBrowserOnExit = true,
  } = options;

  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-chrisguillebeau-${slot}`);
  let context;
  let shouldClose = closeBrowserOnExit;

  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chrome",
      headless,
      viewport: null,
      ignoreDefaultArgs: ["--enable-automation"],
      args: ["--disable-blink-features=AutomationControlled"],
    });

    if (seedCookies) {
      const cookiesPath = path.isAbsolute(cookiesFile)
        ? cookiesFile
        : path.join(__dirname, cookiesFile);
      const cookieHost = new URL(url).hostname;
      const cookies = loadCookiesTxt(cookiesPath, cookieHost);
      if (cookies.length) {
        await context.addCookies(cookies);
        console.log(`[Slot ${slot}] Seeded ${cookies.length} cookies for ${cookieHost}`);
      }
    }

    const page = context.pages()[0] || (await context.newPage());
    console.log(`[Slot ${slot}] Navigating to ${url}...`);
    await page.goto(url, { waitUntil: "domcontentloaded" });

    if (await hasRateLimit(page)) {
      const outcome = {
        ok: false,
        reason: "rate_limited",
        message: RATE_LIMIT_TEXT,
        html: await safeHtml(page),
      };
      return await finalizeOutcome(page, outcome, { slot, email, snapshotHtml, keepOpenMs });
    }

    let emailInput = await pickVisible(page, EMAIL_SELECTORS);
    if (!emailInput) {
      console.log(
        `[Slot ${slot}] Form not ready for ${email}. Waiting up to ${Math.round(
          challengeTimeoutMs / 1000
        )}s for form or challenge...`
      );
      await page
        .locator(EMAIL_SELECTORS.join(", "))
        .first()
        .waitFor({ state: "visible", timeout: challengeTimeoutMs });
      emailInput = await pickVisible(page, EMAIL_SELECTORS);
    }

    if (!emailInput) {
      throw new Error("Email input never became visible");
    }

    const baselineNorm = normalizeText(await safeInnerText(page));

    if (firstName) {
      const firstNameInput = await pickVisible(page, FIRST_NAME_SELECTORS);
      if (firstNameInput) {
        await firstNameInput.scrollIntoViewIfNeeded().catch(() => {});
        await firstNameInput.click();
        await firstNameInput.fill(firstName);
        console.log(`[Slot ${slot}] Filled first name "${firstName}"`);
      }
    }

    await emailInput.scrollIntoViewIfNeeded().catch(() => {});
    await emailInput.click();
    await emailInput.fill(email);
    console.log(`[Slot ${slot}] Filled email ${email}`);

    if (includeCourseOptIn) {
      await ensureCourseOptIn(page, email, slot);
    }

    const submitBtn =
      (await pickVisible(page, SUBMIT_SELECTORS)) ||
      (await pickFirstMatching(page, SUBMIT_SELECTORS));
    if (!submitBtn) {
      throw new Error(`Submit button not found (tried: ${SUBMIT_SELECTORS.join(", ")})`);
    }

    await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
    await submitBtn.click({ timeout: 10000 }).catch(async () => {
      await submitBtn.click({ force: true, timeout: 10000 });
    });
    console.log(`[Slot ${slot}] Clicked Subscribe for ${email}.`);

    await page.waitForTimeout(3000);
    const postChallenge = await waitForHumanChallenge(page, email, slot, {
      timeoutMs: challengeTimeoutMs,
      label: "after clicking Subscribe",
      watchOutcome: true,
      baselineNorm,
    });

    let outcome = postChallenge.outcome;

    if (!outcome) {
      if (resubmitAfterChallenge && postChallenge.present && postChallenge.solved) {
        const settled = await waitForOutcome(page, baselineNorm, 6000, email, slot, {
          quiet: true,
        });

        if (settled.ok || settled.reason === "error" || settled.reason === "rate_limited") {
          outcome = settled;
        } else {
          const again =
            (await pickVisible(page, SUBMIT_SELECTORS)) ||
            (await pickFirstMatching(page, SUBMIT_SELECTORS));
          if (again) {
            await again.click({ force: true }).catch(() => {});
            console.log(`[Slot ${slot}] Clicked Subscribe again after CAPTCHA was solved.`);
          }
          outcome = await waitForOutcome(page, baselineNorm, resultTimeoutMs, email, slot);
        }
      } else {
        outcome = await waitForOutcome(page, baselineNorm, resultTimeoutMs, email, slot);
      }
    }

    shouldClose = closeBrowserOnExit || Boolean(outcome && outcome.ok);
    return await finalizeOutcome(page, outcome, { slot, email, snapshotHtml, keepOpenMs });
  } catch (err) {
    console.error(`[Slot ${slot}] ChrisGuillebeauRunner error for ${email}:`, err);
    shouldClose = closeBrowserOnExit;
    throw err;
  } finally {
    if (context && shouldClose) {
      await context.close().catch(() => {});
    } else if (context) {
      console.log(`[Slot ${slot}] Leaving Chrome window open so you can inspect the page.`);
    }
  }
}

function buildStandardResponse({ email, status, message, nameofnewsletter }) {
  return {
    email: email || "",
    status: status === "success" ? "success" : "error",
    message: message || "",
    nameofnewsletter: nameofnewsletter || "Chris Guillebeau (404605)",
  };
}

function isBrowserClosedError(err) {
  const text = String((err && (err.message || err)) || "").toLowerCase();
  return (
    text.includes("target page, context or browser has been closed") ||
    text.includes("browser has been closed") ||
    text.includes("context has been closed") ||
    text.includes("target closed")
  );
}

async function runConvertKitSubscription(email, slot = 1, options = {}) {
  const resolvedSlot = Number.isInteger(slot) ? slot : Number.parseInt(slot, 10) || 1;
  const nameofnewsletter = options.nameofnewsletter || "Chris Guillebeau (404605)";
  const capturedLogs = [];
  const capturedErrors = [];

  const origLog = console.log;
  const origError = console.error;

  console.log = (...args) => {
    const line = args
      .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
      .join(" ");
    capturedLogs.push(line);
    origLog.apply(console, args);
  };

  console.error = (...args) => {
    const line = args
      .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
      .join(" ");
    capturedErrors.push(line);
    origError.apply(console, args);
  };

  try {
    const outcome = await ChrisGuillebeauRunner(email, resolvedSlot, options);

    const confirmedLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("Confirmed:"));
    const rateLimitLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("Rate limit exceeded") || l.includes("Rate limit hit:"));
    const notSubscribedLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("Not subscribed"));

    if (outcome && outcome.ok) {
      const msg =
        (confirmedLine && confirmedLine.replace(/^.*?Confirmed:\s*/, "").trim()) ||
        outcome.message ||
        SUCCESS_TEXT;
      return buildStandardResponse({
        email,
        status: "success",
        message: msg,
        nameofnewsletter,
      });
    }

    const failMessage =
      (rateLimitLine && rateLimitLine.replace(/^.*?(?:Rate limit hit:|Rate limit exceeded)\s*:?\s*/, "").trim()) ||
      (notSubscribedLine && notSubscribedLine.replace(/^.*?:\s*/, "").trim()) ||
      (outcome && outcome.message) ||
      `Subscription did not complete for ${email}`;

    return buildStandardResponse({
      email,
      status: "error",
      message: failMessage,
      nameofnewsletter,
    });
  } catch (err) {
    const errMessage = isBrowserClosedError(err)
      ? "Browser or page was closed before subscription completed"
      : (err && err.message) ||
        capturedErrors[capturedErrors.length - 1] ||
        "Unknown error during Chris Guillebeau subscription";

    return buildStandardResponse({
      email,
      status: "error",
      message: errMessage,
      nameofnewsletter,
    });
  } finally {
    console.log = origLog;
    console.error = origError;
  }
}

if (require.main === module) {
  const [, , emailArg, slotArg] = process.argv;
  const email = emailArg || process.env.SUBSCRIBE_EMAIL || "mohamedzaariy@gmail.com";
  const slot = Number.parseInt(slotArg, 10) || 1;

  runConvertKitSubscription(email, slot, { snapshotHtml: true })
    .then((result) => {
      console.log("Standard response:", result);
      process.exitCode = result.status === "success" ? 0 : 1;
    })
    .catch((err) => {
      console.error("runConvertKitSubscription error:", err);
      process.exitCode = 1;
    });
}

module.exports = ChrisGuillebeauRunner;
module.exports.ChrisGuillebeauRunner = ChrisGuillebeauRunner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runConvertKitSubscription = runConvertKitSubscription;
module.exports.loadCookiesTxt = loadCookiesTxt;
module.exports.normalizeText = normalizeText;
module.exports.detectChallenge = detectChallenge;