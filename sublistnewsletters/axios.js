const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const URL = "https://www.axios.com/newsletters/axios-pro-rata";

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

async function AxiosRunner(email, slot = 0) {
  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-${slot}`);
  let context;

  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chrome",
      headless: false,
      viewport: null,
      ignoreDefaultArgs: ["--enable-automation"],
      args: ["--disable-blink-features=AutomationControlled"],
    });

    await context.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", {
        get: () => false,
      });
    });

    const cookiesPath = path.join(__dirname, "./allCookies/axiosCookies.txt");
    const cookies = loadCookiesTxt(cookiesPath, "axios.com");
    if (cookies.length) await context.addCookies(cookies);
    console.log(`[Slot ${slot}] Loaded ${cookies.length} cookies for ${email}`);

    const page = context.pages()[0] || (await context.newPage());
    await page.goto(URL, { waitUntil: "domcontentloaded" });

    // Locate the email input inside the "Sign up for Axios Pro Rata" form
    const emailInput = page
      .locator('input[type="email"], input[name*="email" i], input[placeholder*="email" i]')
      .first();

    // If Cloudflare / verification appears before the form loads, wait up to 5 minutes for you to solve it
    try {
      await emailInput.waitFor({ state: "visible", timeout: 8000 });
    } catch {
      console.log(`[Slot ${slot}] Verification/challenge showing for ${email}. Solve it in Chrome...`);
      await emailInput.waitFor({ state: "visible", timeout: 5 * 60 * 1000 });
    }

    await emailInput.fill(email);

    // Find the "Sign up" / "Subscribe" submit button in the same form
    const form = emailInput.locator("xpath=ancestor::form[1]");
    const submitBtn = form
      .locator('button[type="submit"], button:has-text("Sign up"), button:has-text("Subscribe")')
      .first();

    // Watch for the actual subscription API response after clicking Sign up
    const subscribeResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/newsletter-subscriptions/subscribe") &&
        res.request().method() === "POST",
      { timeout: 5 * 60 * 1000 } // Gives you up to 5 minutes to solve any post-click captcha manually
    );
    void subscribeResponsePromise.catch(() => {});

    await page.waitForTimeout(1500);
    await submitBtn.click();
    console.log(`[Slot ${slot}] Clicked Sign up for ${email}. If a captcha appears, solve it in Chrome...`);

    const response = await subscribeResponsePromise;
    const rawBody = await response.text().catch(() => "");
    console.log(`[Slot ${slot}] (${email}) Subscribe API status:`, response.status());
    if (rawBody) {
      console.log(`[Slot ${slot}] (${email}) API body:`, rawBody);
    }

    // Wait up to 15s for the confirmation message to render on the page
    const confirmTarget = "Please check your email to confirm the accepted newsletter subscriptions";
    let foundOnPage = false;

    try {
      await page.waitForFunction(
        (expected) => document.body && document.body.innerText.includes(expected),
        confirmTarget,
        { timeout: 15000 }
      );
      foundOnPage = true;
    } catch {
      // Fallback: check if a status/confirmation container updated with different wording
    }

    const bodyText = await page.locator("body").innerText().catch(() => "");
    if (foundOnPage || bodyText.includes(confirmTarget)) {
      console.log(`[Slot ${slot}] (${email}) Confirmed: ${confirmTarget}`);
    } else if (rawBody.includes(confirmTarget)) {
      console.log(`[Slot ${slot}] (${email}) Confirmed in API response: ${confirmTarget}`);
    } else {
      console.log(`[Slot ${slot}] (${email}) Confirmation phrase not seen yet.`);
    }

    await page.waitForTimeout(2500);
  } catch (err) {
    console.error(`[Slot ${slot}] AxiosRunner error:`, err);
    throw err;
  } finally {
    if (context) await context.close();
  }
}

const CONFIRM_TARGET =
  "Please check your email to confirm the accepted newsletter subscriptions";

function buildStandardResponse({ email, status, message, nameofnewsletter }) {
  return {
    email: String(email || ""),
    status: status === "success" ? "success" : "error",
    message: String(message || ""),
    nameofnewsletter: String(nameofnewsletter || ""),
  };
}
async function runAxiosSubscription(email, slot = 0, options = {}) {
  const { nameofnewsletter = "Axios Pro Rata" } = options;
  const logs = [];
  const origLog = console.log;

  console.log = (...args) => {
    const line = args.join(" ");
    logs.push(line);
    origLog(...args);
  };

  try {
    await AxiosRunner(email, slot);

    const confirmedLine = logs.find((l) => l.includes(`Confirmed: ${CONFIRM_TARGET}`));
    const apiConfirmedLine = logs.find((l) =>
      l.includes(`Confirmed in API response: ${CONFIRM_TARGET}`)
    );

    if (confirmedLine || apiConfirmedLine) {
      return buildStandardResponse({
        email,
        status: "success",
        message: CONFIRM_TARGET,
        nameofnewsletter,
      });
    }

    const apiBodyLine = logs.find((l) => l.includes("API body:"));
    const fallbackMessage = apiBodyLine
      ? apiBodyLine.split("API body:")[1]?.trim() || "Confirmation phrase not seen yet."
      : "Confirmation phrase not seen yet.";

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
// AxiosRunner("mohamedzaariy@gmail.com", 1).catch((err) => {
//   console.error("AxiosRunner error:", err);
// });

module.exports = AxiosRunner;
module.exports.AxiosRunner = AxiosRunner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runAxiosSubscription = runAxiosSubscription;