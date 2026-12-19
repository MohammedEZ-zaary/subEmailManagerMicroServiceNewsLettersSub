/**
 * Beehiiv newsletter subscribe automation.
 *
 * Target page : https://wright-on-leadership.beehiiv.com/
 * Form action : https://wright-on-leadership.beehiiv.com/create (method="post")
 * Success text: "Subscribed!" - beehiiv renders it into the page after a good submit.
 *
 * If a CAPTCHA (Cloudflare Turnstile / reCAPTCHA / hCaptcha) shows up, the script
 * does NOT try to solve or click it: it waits for YOU to solve it in the Chrome
 * window, then continues on its own—unless "Rate limit exceeded" appears.
 *
 * Usage:
 *   node beehiiv-runner.js you@example.com
 *   node beehiiv-runner.js you@example.com 2
 */

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const PAGE_URL = "https://wright-on-leadership.beehiiv.com/";

// Rendered after a successful submit when the site uses single opt-in.
const SUCCESS_TEXT = "Subscribed!";
// Rendered instead when the site asks the reader to confirm by email (double opt-in).
const SUCCESS_ALTS = [
  "you're subscribed",
  "you are subscribed",
  "check your inbox",
  "check your email",
  "confirm your subscription",
];
// Value of <input name="subscribe_error_message"> on a failed submit.
const ERROR_TEXT = "Oops, something went wrong.";
// Immediate abort marker when rate-limited.
const RATE_LIMIT_TEXT = "Rate limit exceeded";

// <input name="email" type="email" placeholder="Your email address">
const EMAIL_SELECTORS = [
  'input[type="email"][name="email"]',
  'form input[name="email"]',
  'form input[type="email"]',
];

// <button type="submit" data-node-id="...__subscribe_button">Send me Tuesday's issue</button>
const SUBMIT_SELECTORS = [
  'button[data-node-id$="__subscribe_button"]',
  'form.contents button[type="submit"]',
  'form button[type="submit"]',
];

// <input type="checkbox" name="tos_consent"> - checked by default in the markup.
const CONSENT_SELECTORS = [
  'input[type="checkbox"][name="tos_consent"]',
  'form input[type="checkbox"]',
];

// Visible challenge widgets across frames.
const WIDGET_SELECTORS = [
  'iframe[src*="challenges.cloudflare.com"]', // Cloudflare Turnstile
  ".cf-turnstile",
  'iframe[src*="recaptcha"]', // Google reCAPTCHA
  "div.g-recaptcha",
  "#recaptcha-anchor",
  'iframe[src*="hcaptcha.com"]', // hCaptcha
  "div.h-captcha",
  '[id*="turnstile"]',
  '[class*="turnstile"]',
];

// Hidden fields the widget fills in when the challenge passes.
const TOKEN_SELECTORS = [
  'textarea[name="cf-turnstile-response"]',
  'input[name="cf-turnstile-response"]',
  'textarea[name="g-recaptcha-response"]',
  'input[name="g-recaptcha-response"]',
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
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const SUCCESS_NORM = normalizeText(SUCCESS_TEXT);
const SUCCESS_ALT_NORMS = SUCCESS_ALTS.map(normalizeText);
const ERROR_NORM = normalizeText(ERROR_TEXT);
const RATE_LIMIT_NORM = normalizeText(RATE_LIMIT_TEXT);

/** True when `needle` is on the page now but was not there before submitting. */
function isNewPhrase(needle, norm, baselineNorm) {
  return norm.includes(needle) && !baselineNorm.includes(needle);
}

/** Maps rendered page text (or raw HTML fallback) to a terminal outcome, or null. */
function classifyPageText(norm, baselineNorm, htmlNorm = "") {
  if (norm.includes(RATE_LIMIT_NORM) || htmlNorm.includes(RATE_LIMIT_NORM)) {
    return { reason: "rate_limited", message: RATE_LIMIT_TEXT };
  }
  if (norm.includes(ERROR_NORM)) {
    return { reason: "error", message: ERROR_TEXT };
  }
  if (isNewPhrase(SUCCESS_NORM, norm, baselineNorm)) {
    return { reason: "subscribed", message: SUCCESS_TEXT };
  }
  const alt = SUCCESS_ALT_NORMS.find((needle) => isNewPhrase(needle, norm, baselineNorm));
  if (alt) {
    return { reason: "double_opt_in", message: alt };
  }
  return null;
}

async function hasRateLimit(page) {
  const [bodyText, html] = await Promise.all([safeInnerText(page), safeHtml(page)]);
  return (
    normalizeText(bodyText).includes(RATE_LIMIT_NORM) ||
    normalizeText(html).includes(RATE_LIMIT_NORM)
  );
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

async function safeInnerText(page) {
  return page
    .evaluate(() => (document.body ? document.body.innerText : ""))
    .catch(() => "");
}

async function safeHtml(page) {
  return page.content().catch(() => "");
}

function challengeKind(selector) {
  if (/recaptcha|g-recaptcha/.test(selector)) return "reCAPTCHA";
  if (/hcaptcha|h-captcha/.test(selector)) return "hCaptcha";
  if (/cloudflare|turnstile/.test(selector)) return "Cloudflare Turnstile";
  return "CAPTCHA";
}

/**
 * Looks for a challenge widget across all frames and checks whether it has passed.
 */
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

  // reCAPTCHA also exposes its state inline once the box is ticked.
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

async function ensureConsent(page, email, slot) {
  const consent = await pickVisible(page, CONSENT_SELECTORS);
  if (!consent) {
    console.log(`[Slot ${slot}] (${email}) No consent checkbox on page; continuing.`);
    return false;
  }

  if (await consent.isChecked().catch(() => false)) return true;

  await consent.check({ timeout: 5000 }).catch(async () => {
    const label = page.locator('label:has(input[name="tos_consent"])').first();
    if ((await label.count().catch(() => 0)) > 0) {
      await label.click({ timeout: 5000 }).catch(() => {});
    }
  });

  const checked = await consent.isChecked().catch(() => false);
  console.log(
    `[Slot ${slot}] (${email}) Consent checkbox ${checked ? "checked" : "still NOT checked"}.`
  );
  return checked;
}

/**
 * If a CAPTCHA is on screen, prints a banner and blocks until you solve it—
 * unless "Rate limit exceeded" appears.
 */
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
      outcome: { ok: false, reason: "rate_limited", message: RATE_LIMIT_TEXT, html: await safeHtml(page) },
    };
  }

  const info = await detectChallenge(page);

  if (!info.present) {
    console.log(`[Slot ${slot}] (${email}) No challenge widget detected (${label}).`);
    return { present: false, solved: false, timedOut: false, kind: null, outcome: null };
  }

  if (info.solved) {
    console.log(
      `[Slot ${slot}] (${email}) ${info.kind} widget found and already passed; continuing.`
    );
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
    const [bodyText, html] = await Promise.all([safeInnerText(page), safeHtml(page)]);
    const norm = normalizeText(bodyText);
    const htmlNorm = normalizeText(html);

    if (norm.includes(RATE_LIMIT_NORM) || htmlNorm.includes(RATE_LIMIT_NORM)) {
      console.log(`[Slot ${slot}] (${email}) "${RATE_LIMIT_TEXT}" detected while waiting; aborting wait.`);
      return {
        present: true,
        solved: false,
        timedOut: false,
        kind: info.kind,
        outcome: { ok: false, reason: "rate_limited", message: RATE_LIMIT_TEXT, html },
      };
    }

    if (watchOutcome) {
      const result = classifyPageText(norm, baselineNorm, htmlNorm);
      if (result) {
        console.log(
          `[Slot ${slot}] (${email}) Page resolved while waiting -> reason="${result.reason}", message="${result.message}"`
        );
        const current = await detectChallenge(page);
        return {
          present: true,
          solved: current.solved,
          timedOut: false,
          kind: current.kind || info.kind,
          outcome: { ok: result.reason !== "error" && result.reason !== "rate_limited", ...result, html },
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
        `[Slot ${slot}] (${email}) Still waiting for you to solve the CAPTCHA... ` +
          `(${Math.round(lastReportMs / 1000)}s)`
      );
    }

    await page.waitForTimeout(500);
  }

  console.log(
    `[Slot ${slot}] (${email}) CAPTCHA was not solved within ` +
      `${Math.round(timeoutMs / 1000)}s; carrying on and checking the page anyway.`
  );
  return { present: true, solved: false, timedOut: true, kind: info.kind, outcome: null };
}

/**
 * Polls the rendered page text and HTML until a terminal message or rate limit shows up.
 */
async function waitForOutcome(page, baselineNorm, timeoutMs, email, slot, opts = {}) {
  const { quiet = false } = opts;
  const startedAt = Date.now();
  let hinted = false;

  while (Date.now() - startedAt < timeoutMs) {
    const [body, html] = await Promise.all([safeInnerText(page), safeHtml(page)]);
    const htmlNorm = normalizeText(html);
    if (body || html) {
      const norm = normalizeText(body);
      const result = classifyPageText(norm, baselineNorm, htmlNorm);
      if (result) {
        console.log(
          `[Slot ${slot}] (${email}) Matched outcome -> reason="${result.reason}", message="${result.message}"`
        );
        return {
          ok: result.reason !== "error" && result.reason !== "rate_limited",
          reason: result.reason,
          message: result.message,
          html,
        };
      }
    }

    if (!quiet && !hinted && Date.now() - startedAt > 15000) {
      hinted = true;
      console.log(
        `[Slot ${slot}] (${email}) Still waiting for "${SUCCESS_TEXT}". ` +
          `If a challenge or verification box is visible in Chrome, solve it now...`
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
    const outPath = path.join(__dirname, "screenShots", `last-run-beehiiv-slot-${slot}.html`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, outcome.html || "", "utf8");
    console.log(`[Slot ${slot}] (${email}) Saved page snapshot to ${outPath}`);
  }

  if (outcome.ok) {
    console.log(
      `[Slot ${slot}] (${email}) Confirmed: ` +
        `${outcome.reason === "subscribed" ? SUCCESS_TEXT : outcome.message}`
    );
  } else if (outcome.reason === "rate_limited") {
    console.log(`[Slot ${slot}] (${email}) Rate limit hit: ${outcome.message}`);
  } else if (outcome.reason === "error") {
    console.log(`[Slot ${slot}] (${email}) Page error: ${outcome.message}`);
  } else {
    console.log(`[Slot ${slot}] (${email}) Expected "${SUCCESS_TEXT}" not seen yet: ${outcome.message}`);
  }

  if (keepOpenMs > 0) {
    console.log(`[Slot ${slot}] (${email}) Keeping browser open for ${keepOpenMs}ms before exit...`);
    await page.waitForTimeout(keepOpenMs).catch(() => {});
  }
  return outcome;
}

async function BeehiivRunner(email, slot = 0, options = {}) {
  const {
    headless = false,
    // How long to wait for YOU to solve a CAPTCHA.
    challengeTimeoutMs = 10 * 60 * 1000,
    // How long to wait for "Subscribed!" after submitting.
    resultTimeoutMs = 5 * 60 * 1000,
    cookiesFile = "./allCookies/beehiivCookies.txt",
    seedCookies = true,
    snapshotHtml = false,
    // Click subscribe once more if a solved CAPTCHA left the form untouched.
    resubmitAfterChallenge = true,
    url = PAGE_URL,
    keepOpenMs = 1500,
    // Close Chrome automatically by default so the process exits cleanly on completion or rate limit.
    closeBrowserOnExit = true,
  } = options;

  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-beehiiv-${slot}`);
  let context;
  let shouldClose = closeBrowserOnExit;

  try {
    if (headless) {
      console.log(
        `[Slot ${slot}] headless mode is on: if a CAPTCHA appears it cannot be solved by hand.`
      );
    }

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
      } else {
        console.log(
          `[Slot ${slot}] No cookies for ${cookieHost} in ${cookiesFile}; subscribing anonymously.`
        );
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

    await emailInput.scrollIntoViewIfNeeded().catch(() => {});
    await emailInput.click();
    await emailInput.fill(email);
    console.log(`[Slot ${slot}] Filled email ${email}`);

    await ensureConsent(page, email, slot);

    const preChallenge = await waitForHumanChallenge(page, email, slot, {
      timeoutMs: challengeTimeoutMs,
      label: "before submitting",
      watchOutcome: true,
      baselineNorm,
    });

    if (preChallenge.outcome) {
      shouldClose = closeBrowserOnExit || preChallenge.outcome.ok;
      return await finalizeOutcome(page, preChallenge.outcome, {
        slot,
        email,
        snapshotHtml,
        keepOpenMs,
      });
    }

    const submitBtn = await pickVisible(page, SUBMIT_SELECTORS);
    if (!submitBtn) {
      throw new Error(`Submit button not found (tried: ${SUBMIT_SELECTORS.join(", ")})`);
    }
    await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
    await submitBtn.click();
    console.log(`[Slot ${slot}] Clicked subscribe for ${email}.`);

    // Give dynamic challenges/interstitials time to mount after clicking submit.
    await page.waitForTimeout(3000);
    const postChallenge = await waitForHumanChallenge(page, email, slot, {
      timeoutMs: challengeTimeoutMs,
      label: "after clicking subscribe",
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
          const again = await pickVisible(page, SUBMIT_SELECTORS);
          if (again) {
            await again.click().catch(() => {});
            console.log(`[Slot ${slot}] Clicked subscribe again after the CAPTCHA was solved.`);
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
    console.error(`[Slot ${slot}] BeehiivRunner error for ${email}:`, err);
    shouldClose = closeBrowserOnExit;
    throw err;
  } finally {
    if (context && shouldClose) {
      await context.close().catch(() => {});
    } else if (context) {
      console.log(
        `[Slot ${slot}] Leaving Chrome window open so you can inspect the page.`
      );
    }
  }
}

// if (require.main === module) {
//   const [, , emailArg, slotArg] = process.argv;
//   const email = emailArg || process.env.SUBSCRIBE_EMAIL || "";

//   if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
//     console.error("Usage: node beehiiv-runner.js <email> [slot]");
//     process.exit(2);
//   }

//   const slot = Number.parseInt(slotArg, 10) || 1;

//   BeehiivRunner(email, slot, { snapshotHtml: true })
//     .then((result) => {
//       process.exitCode = result.ok ? 0 : 1;
//     })
//     .catch((err) => {
//       console.error("BeehiivRunner error:", err);
//       process.exitCode = 1;
//     });
// }

function buildStandardResponse({ email, status, message, nameofnewsletter }) {
  return {
    email: email || "",
    status: status === "success" ? "success" : "error",
    message: message || "",
    nameofnewsletter: nameofnewsletter || "Wright on Leadership",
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

async function runBeehiivSubscription(email, slot = 1, options = {}) {
  const resolvedSlot = Number.isInteger(slot) ? slot : Number.parseInt(slot, 10) || 1;
  const nameofnewsletter = options.nameofnewsletter || "Wright on Leadership";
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
    const outcome = await BeehiivRunner(email, resolvedSlot, options);

    const confirmedLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("Confirmed:"));
    const rateLimitLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("Rate limit hit:"));
    const pageErrorLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("Page error:"));
    const notSeenLine = [...capturedLogs]
      .reverse()
      .find((l) => l.includes("not seen yet:"));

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
      (rateLimitLine && rateLimitLine.replace(/^.*?Rate limit hit:\s*/, "").trim()) ||
      (pageErrorLine && pageErrorLine.replace(/^.*?Page error:\s*/, "").trim()) ||
      (notSeenLine && notSeenLine.replace(/^.*?not seen yet:\s*/, "").trim()) ||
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
        "Unknown error during Beehiiv subscription";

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
  runBeehiivSubscription("test@gmail.com", 20, {
  snapshotHtml: true,
  closeBrowserOnExit: false,
})
  .then((result) => {
    console.log("Standard response:", result);
  })
  .catch((err) => {
    console.error("runBeehiivSubscription error:", err);
  });
}

module.exports = BeehiivRunner;
module.exports.BeehiivRunner = BeehiivRunner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runBeehiivSubscription = runBeehiivSubscription;
module.exports.loadCookiesTxt = loadCookiesTxt;
module.exports.normalizeText = normalizeText;
module.exports.detectChallenge = detectChallenge;