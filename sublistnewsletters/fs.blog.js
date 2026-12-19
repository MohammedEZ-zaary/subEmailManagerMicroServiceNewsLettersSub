// const { chromium } = require("playwright");
// const fs = require("fs");
// const path = require("path");

// const PAGE_URL = "https://fs.blog/newsletter/";
// const FORM_ACTION_SUBSTRING = "app.kit.com/forms/5703577/subscriptions";
// const CONFIRM_TEXT = "Thanks! I’ve added you to the Sunday Brain Food newsletter.";

// function loadCookiesTxt(filePath, targetHost) {
//   if (!fs.existsSync(filePath)) return [];
//   const cookies = [];

//   for (let line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
//     line = line.trim();
//     if (!line) continue;
//     if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
//     else if (line.startsWith("#")) continue;

//     const parts = line.split("\t");
//     if (parts.length < 7) continue;

//     const rawDomain = parts[0].trim();
//     const cleanDomain = rawDomain.replace(/^\./, "");
//     if (targetHost !== cleanDomain && !targetHost.endsWith("." + cleanDomain)) {
//       continue;
//     }

//     const expiresNum = Number(parts[4]);
//     const cookie = {
//       name: parts[5],
//       value: parts.slice(6).join("\t"),
//       domain: rawDomain,
//       path: parts[2] || "/",
//       secure: parts[3].toUpperCase() === "TRUE",
//     };

//     if (Number.isFinite(expiresNum) && expiresNum > 0) {
//       cookie.expires = expiresNum;
//     }

//     cookies.push(cookie);
//   }

//   return cookies;
// }

// function normalizeQuotes(str) {
//   return String(str || "")
//     .replace(/[\u2018\u2019]/g, "'")
//     .replace(/[\u201C\u201D]/g, '"')
//     .replace(/\s+/g, " ")
//     .trim()
//     .toLowerCase();
// }

// async function BrainFoodRunner(email, slot = 0, options = {}) {
//   const {
//     seedCookiesOnce = true,
//     challengeTimeoutMs = 5 * 60 * 1000,
//     cookiesFile = "./fsCookies.txt",
//   } = options;

//   const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-fs-${slot}`);
//   const markerPath = path.join(userDataDir, ".cookies-seeded");
//   let context;

//   try {
//     context = await chromium.launchPersistentContext(userDataDir, {
//       channel: "chrome",
//       headless: false,
//       viewport: null,
//       ignoreDefaultArgs: ["--enable-automation"],
//       args: ["--disable-blink-features=AutomationControlled"],
//     });

//     const cookiesPath = path.join(__dirname, cookiesFile);
//     const shouldSeed = !seedCookiesOnce || !fs.existsSync(markerPath);

//     if (shouldSeed) {
//       const cookies = loadCookiesTxt(cookiesPath, "fs.blog");
//       if (cookies.length) {
//         await context.addCookies(cookies);
//         fs.writeFileSync(markerPath, new Date().toISOString(), "utf8");
//       }
//       console.log(`[Slot ${slot}] Seeded ${cookies.length} cookies for ${email}`);
//     } else {
//       console.log(`[Slot ${slot}] Reusing existing profile cookies for ${email}`);
//     }

//     const page = context.pages()[0] || (await context.newPage());
//     await page.goto(PAGE_URL, { waitUntil: "domcontentloaded" });

//     const form = page.locator('form.formkit-form[data-sv-form="5703577"]').first();
//     const emailInput = form.locator('input[name="email_address"], .formkit-input').first();

//     try {
//       await emailInput.waitFor({ state: "visible", timeout: 8000 });
//     } catch {
//       console.log(
//         `[Slot ${slot}] Form/challenge loading for ${email}. Complete any prompt in Chrome...`
//       );
//       await emailInput.waitFor({ state: "visible", timeout: challengeTimeoutMs });
//     }

//     await emailInput.click();
//     await emailInput.fill(email);

//     const submitBtn = form.locator('button[data-element="submit"], .formkit-submit').first();
//     await submitBtn.waitFor({ state: "visible", timeout: 10000 });

//     const subscribeResponsePromise = page.waitForResponse(
//       (res) =>
//         res.url().includes(FORM_ACTION_SUBSTRING) && res.request().method() === "POST",
//       { timeout: challengeTimeoutMs }
//     );

//     await submitBtn.click();
//     console.log(`[Slot ${slot}] Clicked submit for ${email}. Complete any prompt in Chrome...`);

//     const response = await subscribeResponsePromise;
//     const status = response.status();
//     const rawBody = await response.text().catch(() => "");

//     console.log(`[Slot ${slot}] (${email}) Subscription API status: ${status}`);
//     if (rawBody) {
//       console.log(`[Slot ${slot}] (${email}) API body: ${rawBody}`);
//     }

//     const normalizedExpected = normalizeQuotes(CONFIRM_TEXT);
//     let confirmedOnPage = false;

//     try {
//       await page.waitForFunction(
//         (expectedNorm) => {
//           const raw = document.body ? document.body.innerText : "";
//           const norm = raw
//             .replace(/[\u2018\u2019]/g, "'")
//             .replace(/[\u201C\u201D]/g, '"')
//             .replace(/\s+/g, " ")
//             .trim()
//             .toLowerCase();
//           return norm.includes(expectedNorm);
//         },
//         normalizedExpected,
//         { timeout: 15000 }
//       );
//       confirmedOnPage = true;
//     } catch {
//       // Fallback to checking API response or error list below
//     }

//     const uiText = await page.locator("body").innerText().catch(() => "");
//     const errorItems = await form
//       .locator('[data-element="errors"] li, .formkit-alert-error li')
//       .allInnerTexts()
//       .catch(() => []);

//     if (
//       confirmedOnPage ||
//       normalizeQuotes(uiText).includes(normalizedExpected) ||
//       normalizeQuotes(rawBody).includes(normalizedExpected)
//     ) {
//       console.log(`[Slot ${slot}] (${email}) Confirmed: ${CONFIRM_TEXT}`);
//     } else if (errorItems.length > 0) {
//       console.log(`[Slot ${slot}] (${email}) Form errors: ${errorItems.join(" | ")}`);
//     } else {
//       console.log(`[Slot ${slot}] (${email}) Expected confirmation text not seen yet.`);
//     }

//     await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
//   } catch (err) {
//     console.error(`[Slot ${slot}] BrainFoodRunner error for ${email}:`, err);
//     throw err;
//   } finally {
//     if (context) await context.close();
//   }
// }

// // Example usage:
// BrainFoodRunner("mohamedzaari988@gmail.com", 1).catch((err) => {
//   console.error("BrainFoodRunner error:", err);
// });

// module.exports = BrainFoodRunner;

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const PAGE_URL = "https://fs.blog/newsletter/";
const FORM_ACTION_SUBSTRING = "app.kit.com/forms/5703577/subscriptions";
const CONFIRM_TEXT = "Thanks! I’ve added you to the Sunday Brain Food newsletter.";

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
      value: parts[6].join("\t"),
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

function normalizeQuotes(str) {
  return String(str || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function isAnyCaptchaChecked(page) {
  const checkSelectors = [
    "#recaptcha-anchor",
    '[role="checkbox"]',
    'input[type="checkbox"]',
  ];

  for (const frame of page.frames()) {
    for (const selector of checkSelectors) {
      const el = frame.locator(selector).first();
      const visible = await el.isVisible().catch(() => false);
      if (!visible) continue;

      const ariaChecked = await el.getAttribute("aria-checked").catch(() => null);
      const isChecked = await el.isChecked().catch(() => false);
      if (ariaChecked === "true" || isChecked) {
        return true;
      }
    }
  }

  return false;
}

async function clickCaptchaCheckboxAndWaitSolved(
  page,
  subscribeResponsePromise,
  email,
  slot,
  timeoutMs = 5 * 60 * 1000
) {
  const checkboxSelectors = [
    ".recaptcha-checkbox-border",
    "#recaptcha-anchor",
    '[role="checkbox"]',
    'input[type="checkbox"]',
  ];

  let clickedCheckbox = false;

  // Poll up to 6s for a visible CAPTCHA checkbox after initial submit click
  for (let attempt = 0; attempt < 12; attempt++) {
    if (await isAnyCaptchaChecked(page)) {
      console.log(`[Slot ${slot}] (${email}) CAPTCHA already solved.`);
      return true;
    }

    for (const frame of page.frames()) {
      for (const selector of checkboxSelectors) {
        const box = frame.locator(selector).first();
        const visible = await box.isVisible().catch(() => false);
        if (!visible) continue;

        await box.scrollIntoViewIfNeeded().catch(() => {});
        await box.click({ timeout: 5000 }).catch(() => {});
        clickedCheckbox = true;
        console.log(
          `[Slot ${slot}] (${email}) Clicked CAPTCHA checkbox. Waiting for solve...`
        );
        break;
      }
      if (clickedCheckbox) break;
    }

    if (clickedCheckbox) break;
    await page.waitForTimeout(500);
  }

  if (!clickedCheckbox) {
    console.log(
      `[Slot ${slot}] (${email}) No visible CAPTCHA checkbox found; waiting for response or manual action.`
    );
    return false;
  }

  // Wait until solved or until the subscription POST already fires
  const deadline = Date.now() + timeoutMs;
  let responseAlreadyArrived = false;
  subscribeResponsePromise.then(() => {
    responseAlreadyArrived = true;
  }).catch(() => {});

  while (Date.now() < deadline) {
    if (responseAlreadyArrived) {
      console.log(`[Slot ${slot}] (${email}) Subscription request already sent.`);
      return true;
    }

    if (await isAnyCaptchaChecked(page)) {
      console.log(`[Slot ${slot}] (${email}) CAPTCHA solved!`);
      return true;
    }

    await page.waitForTimeout(500);
  }

  console.log(`[Slot ${slot}] (${email}) Timed out waiting for CAPTCHA solve.`);
  return false;
}

async function BrainFoodRunner(email, slot = 0, options = {}) {
  const {
    seedCookiesOnce = true,
    challengeTimeoutMs = 5 * 60 * 1000,
    cookiesFile = "./fsCookies.txt",
  } = options;

  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-fs-${slot}`);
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
      const cookies = loadCookiesTxt(cookiesPath, "fs.blog");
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

    const form = page.locator('form.formkit-form[data-sv-form="5703577"]').first();
    const emailInput = form.locator('input[name="email_address"], .formkit-input').first();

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

    const submitBtn = form.locator('button[data-element="submit"], .formkit-submit').first();
    await submitBtn.waitFor({ state: "visible", timeout: 10000 });

    const subscribeResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes(FORM_ACTION_SUBSTRING) && res.request().method() === "POST",
      { timeout: challengeTimeoutMs }
    );
    void subscribeResponsePromise.catch(() => {});

    await submitBtn.click();
    console.log(`[Slot ${slot}] Clicked submit for ${email}.`);

    const solved = await clickCaptchaCheckboxAndWaitSolved(
      page,
      subscribeResponsePromise,
      email,
      slot,
      challengeTimeoutMs
    );

    // Once solved, press the subscribe/submit button if still visible & enabled
    if (solved) {
      const canClickAgain = await submitBtn.isVisible().catch(() => false);
      if (canClickAgain) {
        await submitBtn.click({ timeout: 5000 }).catch(() => {});
        console.log(`[Slot ${slot}] (${email}) Pressed subscribe button after CAPTCHA solve.`);
      }
    }

    const response = await subscribeResponsePromise;
    const status = response.status();
    const rawBody = await response.text().catch(() => "");

    console.log(`[Slot ${slot}] (${email}) Subscription API status: ${status}`);
    if (rawBody) {
      console.log(`[Slot ${slot}] (${email}) API body: ${rawBody}`);
    }

    const normalizedExpected = normalizeQuotes(CONFIRM_TEXT);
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
          return norm.includes(expectedNorm);
        },
        normalizedExpected,
        { timeout: 15000 }
      );
      confirmedOnPage = true;
    } catch {
      // Fallback to checking API response or error list below
    }

    const uiText = await page.locator("body").innerText().catch(() => "");
    const errorItems = await form
      .locator('[data-element="errors"] li, .formkit-alert-error li')
      .allInnerTexts()
      .catch(() => []);

    if (
      confirmedOnPage ||
      normalizeQuotes(uiText).includes(normalizedExpected) ||
      normalizeQuotes(rawBody).includes(normalizedExpected)
    ) {
      console.log(`[Slot ${slot}] (${email}) Confirmed: ${CONFIRM_TEXT}`);
    } else if (errorItems.length > 0) {
      console.log(`[Slot ${slot}] (${email}) Form errors: ${errorItems.join(" | ")}`);
    } else {
      console.log(`[Slot ${slot}] (${email}) Expected confirmation text not seen yet.`);
    }

    await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  } catch (err) {
    console.error(`[Slot ${slot}] BrainFoodRunner error for ${email}:`, err);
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

async function runBrainFoodSubscription(email, slot = 0, options = {}) {
  const { nameofnewsletter = "Sunday Brain Food" } = options;
  const logs = [];
  const origLog = console.log;

  console.log = (...args) => {
    const line = args.join(" ");
    logs.push(line);
    origLog(...args);
  };

  try {
    await BrainFoodRunner(email, slot, options);

    const confirmedLine = logs.find((l) => l.includes(`Confirmed: ${CONFIRM_TEXT}`));
    if (confirmedLine) {
      return buildStandardResponse({
        email,
        status: "success",
        message: CONFIRM_TEXT,
        nameofnewsletter,
      });
    }

    const formErrorsLine = logs.find((l) => l.includes("Form errors:"));
    if (formErrorsLine) {
      const msg = formErrorsLine.split("Form errors:")[1]?.trim() || "Form error";
      return buildStandardResponse({
        email,
        status: "error",
        message: msg,
        nameofnewsletter,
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

module.exports = BrainFoodRunner;
module.exports.BrainFoodRunner = BrainFoodRunner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runBrainFoodSubscription = runBrainFoodSubscription;
