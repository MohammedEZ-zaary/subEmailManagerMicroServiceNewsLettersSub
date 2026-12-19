/**
 * Cat e-News ("Let's Do The Work") newsletter subscribe automation.
 *
 * Target page : https://www.cat.com/en_US/campaigns/awareness/lets-do-the-work/e-news.html
 * Expected text: "Thanks for Signing Up"
 *
 * If a CAPTCHA (reCAPTCHA / Cloudflare Turnstile / hCaptcha) shows up, the script
 * does NOT try to solve or click it: it waits for YOU to solve it in the Chrome
 * window, then continues on its own—unless "Rate limit exceeded" appears.
 *
 * Usage:
 *   node cat-enews-runner.js you@example.com
 *   node cat-enews-runner.js you@example.com 2
 */

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const PAGE_URL =
  "https://www.cat.com/en_US/campaigns/awareness/lets-do-the-work/e-news.html";

const firstNames = [
  "Liam", "Noah", "Oliver", "Elijah", "Lucas", "Mason", "Logan", "Ethan",
  "Aiden", "Mateo", "Sofia", "Mia", "Amelia", "Harper", "Evelyn", "Luna",
  "Camila", "Aria", "Nora", "Chloe"
];

const lastNames = [
  "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis",
  "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson",
  "Thomas", "Taylor", "Moore", "Jackson", "Martin"
];

const companies = [
  "Apex Logistics", "Northstar Builders", "Atlas Industrial", "Summit Freight",
  "Vertex Mining", "Horizon Civil", "Pioneer Earthworks", "Metro Supply"
];

const countries = [
  { code: "AL", label: "Albania" },
  { code: "DZ", label: "Algeria" },
  { code: "AR", label: "Argentina" },
  { code: "AU", label: "Australia" },
  { code: "AT", label: "Austria" },
  { code: "BE", label: "Belgium" },
  { code: "BR", label: "Brazil" },
  { code: "CA", label: "Canada" },
  { code: "CL", label: "Chile" },
  { code: "CO", label: "Colombia" },
  { code: "HR", label: "Croatia" },
  { code: "CZ", label: "Czechia" },
  { code: "DK", label: "Denmark" },
  { code: "EG", label: "Egypt" },
  { code: "FI", label: "Finland" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
  { code: "GR", label: "Greece" },
  { code: "HU", label: "Hungary" },
  { code: "IN", label: "India" },
  { code: "ID", label: "Indonesia" },
  { code: "IE", label: "Ireland" },
  { code: "IT", label: "Italy" },
  { code: "JP", label: "Japan" },
  { code: "JO", label: "Jordan" },
  { code: "KE", label: "Kenya" },
  { code: "MY", label: "Malaysia" },
  { code: "MX", label: "Mexico" },
  { code: "MA", label: "Morocco" },
  { code: "NL", label: "Netherlands" },
  { code: "NZ", label: "New Zealand" },
  { code: "NG", label: "Nigeria" },
  { code: "NO", label: "Norway" },
  { code: "OM", label: "Oman" },
  { code: "PE", label: "Peru" },
  { code: "PH", label: "Philippines" },
  { code: "PL", label: "Poland" },
  { code: "PT", label: "Portugal" },
  { code: "QA", label: "Qatar" },
  { code: "RO", label: "Romania" },
  { code: "SA", label: "Saudi Arabia" },
  { code: "SG", label: "Singapore" },
  { code: "ZA", label: "South Africa" },
  { code: "KR", label: "South Korea" },
  { code: "ES", label: "Spain" },
  { code: "SE", label: "Sweden" },
  { code: "CH", label: "Switzerland" },
  { code: "TH", label: "Thailand" },
  { code: "TN", label: "Tunisia" },
  { code: "TR", label: "Turkey" },
  { code: "AE", label: "United Arab Emirates" },
  { code: "GB", label: "United Kingdom" },
  { code: "US", label: "United States" },
  { code: "VN", label: "Vietnam" }
];

const industries = [
  "Demolition & Scrap",
  "Agriculture",
  "Construction",
  "Forestry",
  "Landscaping",
  "Mining",
  "Oil & Gas",
  "Power Generation",
  "Quarry & Aggregates",
  "Transportation",
  "Waste"
];

function getRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function createRandomEntry(email) {
  return {
    email,
    firstName: getRandomItem(firstNames),
    lastName: getRandomItem(lastNames),
    companyName: getRandomItem(companies),
    country: getRandomItem(countries),
    industry: getRandomItem(industries),
  };
}

const SUCCESS_TEXT = "Thanks for Signing Up";
const SUCCESS_ALTS = [
  "thanks for signing up",
  "thank you for signing up",
  "check your email",
  "good stuff is headed to your inbox soon",
  "enews-thank-you",
  "subscribed",
  "check your inbox",
];

const ERROR_TEXTS = [
  "select at least one topic",
  "system optin email is required",
  "select the system opt-in email or deselect all topics",
  "enter a valid first name",
  "enter a valid last name",
  "oops, something went wrong.",
  "something went wrong",
  "invalid email",
  "please enter a valid email",
];

const RATE_LIMIT_TEXT = "Rate limit exceeded";

const FIRST_NAME_SELECTORS = ['#firstName', 'input[name="firstName"]'];
const LAST_NAME_SELECTORS = ['#lastName', 'input[name="lastName"]'];
const COMPANY_NAME_SELECTORS = ['#companyName', 'input[name="companyName"]'];
const NO_COMPANY_SELECTORS = ['#noCompanyName', 'input[name="noCompanyName"]'];
const COUNTRY_SELECTORS = ['#mailingCountry', 'select[name="mailingCountry"]'];
const INDUSTRY_SELECTORS = ['#industryLevel2Master', 'select[name="industryLevel2Master"]'];
const EMAIL_SELECTORS = [
  '#email',
  '#emailAddress',
  'input[name="email"]',
  'input[name="emailAddress"]',
  'input[type="email"]',
  'input[name*="email" i]',
];

const SUBMIT_SELECTORS = [
  '#submitBtn',
  'input[type="submit"]#submitBtn',
  'input[type="submit"][value="Submit"]',
  'input[type="submit"]',
  'button[type="submit"]',
];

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

async function getVisibleValidationErrors(page) {
  const scopes = [page, ...page.frames().filter((f) => f !== page.mainFrame())];
  const messages = [];

  for (const scope of scopes) {
    const found = await scope
      .evaluate(() => {
        const out = [];
        const labels = Array.from(document.querySelectorAll("label[id^='error-msg-'], .error"));
        for (const el of labels) {
          const style = window.getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          const visible =
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity) !== 0 &&
            (rect.width > 0 || rect.height > 0);
          if (!visible) continue;
          const txt = (el.innerText || el.textContent || "").trim();
          if (txt) out.push(txt);
        }
        return out;
      })
      .catch(() => []);
    for (const m of found) {
      if (!messages.includes(m)) messages.push(m);
    }
  }
  return messages;
}

async function collectAllTextAndHtml(page) {
  const mainText = await page
    .evaluate(() => (document.body ? document.body.innerText : ""))
    .catch(() => "");
  const frameTexts = await Promise.all(
    page
      .frames()
      .filter((f) => f !== page.mainFrame())
      .map((f) =>
        f
          .evaluate(() => (document.body ? document.body.innerText : ""))
          .catch(() => "")
      )
  );
  const html = await page.content().catch(() => "");
  const currentUrl = page.url() || "";
  return {
    combinedText: [mainText, ...frameTexts, currentUrl].join(" \n "),
    html,
  };
}

function classifyPageText(norm, baselineNorm, htmlNorm = "", visibleValidationErrors = []) {
  if (norm.includes(RATE_LIMIT_NORM) || htmlNorm.includes(RATE_LIMIT_NORM)) {
    return { reason: "rate_limited", message: RATE_LIMIT_TEXT };
  }
  if (isNewPhrase(SUCCESS_NORM, norm, baselineNorm)) {
    return { reason: "subscribed", message: SUCCESS_TEXT };
  }
  const alt = SUCCESS_ALT_NORMS.find((needle) => isNewPhrase(needle, norm, baselineNorm));
  if (alt) {
    return { reason: "subscribed", message: alt };
  }
  if (visibleValidationErrors.length > 0) {
    return { reason: "error", message: visibleValidationErrors.join(" | ") };
  }
  const errMatch = ERROR_NORMS.find((needle) => isNewPhrase(needle, norm, baselineNorm));
  if (errMatch) {
    return { reason: "error", message: errMatch };
  }
  return null;
}

async function hasRateLimit(page) {
  const { combinedText, html } = await collectAllTextAndHtml(page);
  return (
    normalizeText(combinedText).includes(RATE_LIMIT_NORM) ||
    normalizeText(html).includes(RATE_LIMIT_NORM)
  );
}

function isOnENewsPage(currentUrl, targetUrl) {
  try {
    const cur = new globalThis.URL(currentUrl);
    const tgt = new globalThis.URL(targetUrl);
    return cur.hostname === tgt.hostname && cur.pathname.toLowerCase().includes("e-news");
  } catch {
    return false;
  }
}

function isRedirectedOffENews(currentUrl, targetUrl) {
  try {
    const cur = new globalThis.URL(currentUrl);
    const tgt = new globalThis.URL(targetUrl);
    if (cur.hostname !== tgt.hostname) return false;
    return !cur.pathname.toLowerCase().includes("e-news");
  } catch {
    return false;
  }
}

async function ensureOnTargetPage(page, targetUrl, email, slot) {
  const currentUrl = page.url();
  if (isRedirectedOffENews(currentUrl, targetUrl)) {
    console.log(
      `[Slot ${slot}] (${email}) Page redirected to ${currentUrl}; returning to ${targetUrl}...`
    );
    await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000).catch(() => {});
    return true;
  }
  return false;
}

async function waitForFormScope(page, timeoutMs = 45000) {
  const probeSelectors = ["#firstName", "#mailingCountry", "#submitBtn"];
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const scopes = [page, ...page.frames().filter((f) => f !== page.mainFrame())];
    for (const scope of scopes) {
      for (const selector of probeSelectors) {
        const loc = scope.locator(selector).first();
        const count = await loc.count().catch(() => 0);
        if (count > 0 && (await loc.isVisible().catch(() => false))) {
          return scope;
        }
      }
    }
    await page.waitForTimeout(300);
  }
  return null;
}

async function pickFieldInScope(scope, selectors) {
  for (const selector of selectors) {
    const loc = scope.locator(selector).first();
    const count = await loc.count().catch(() => 0);
    if (count > 0 && (await loc.isVisible().catch(() => false))) {
      return loc;
    }
  }
  for (const selector of selectors) {
    const loc = scope.locator(selector).first();
    const count = await loc.count().catch(() => 0);
    if (count > 0) {
      return loc;
    }
  }
  return null;
}

async function pickFieldAcrossPageAndFrames(page, preferredScope, selectors) {
  const candidateScopes = [
    ...(preferredScope ? [preferredScope] : []),
    page,
    ...page.frames().filter((f) => f !== page.mainFrame()),
  ];
  const seen = new Set();
  for (const scope of candidateScopes) {
    if (!scope || seen.has(scope)) continue;
    seen.add(scope);
    for (const selector of selectors) {
      const loc = scope.locator(selector).first();
      const count = await loc.count().catch(() => 0);
      if (count > 0 && (await loc.isVisible().catch(() => false))) {
        return { scope, locator: loc };
      }
    }
  }
  for (const scope of seen) {
    for (const selector of selectors) {
      const loc = scope.locator(selector).first();
      const count = await loc.count().catch(() => 0);
      if (count > 0) {
        return { scope, locator: loc };
      }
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

async function fillTextField(scope, selectors, value, label, email, slot) {
  const loc = await pickFieldInScope(scope, selectors);
  if (!loc) {
    console.log(`[Slot ${slot}] (${email}) Field not found for ${label}`);
    return false;
  }
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  await loc.click({ force: true }).catch(() => {});
  await loc.fill("");
  await loc.type(String(value), { delay: 15 }).catch(async () => {
    await loc.fill(String(value));
  });
  await loc.dispatchEvent("input").catch(() => {});
  await loc.dispatchEvent("change").catch(() => {});
  await loc.dispatchEvent("blur").catch(() => {});
  console.log(`[Slot ${slot}] (${email}) Filled ${label}="${value}"`);
  return true;
}

async function fillAndVerifyEmail(page, preferredScope, email, slot, timeoutMs = 15000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const found = await pickFieldAcrossPageAndFrames(page, preferredScope, EMAIL_SELECTORS);
    if (found && found.locator) {
      const loc = found.locator;
      await loc.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      await loc.click({ force: true }).catch(() => {});
      await loc.fill("").catch(() => {});
      await loc.type(String(email), { delay: 20 }).catch(async () => {
        await loc.fill(String(email)).catch(() => {});
      });

      const currentVal = await loc.inputValue().catch(() => "");
      if (currentVal.trim().toLowerCase() !== String(email).trim().toLowerCase()) {
        await loc
          .evaluate((el, val) => {
            el.focus();
            el.value = val;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            el.dispatchEvent(new Event("blur", { bubbles: true }));
          }, String(email))
          .catch(() => {});
      } else {
        await loc.dispatchEvent("input").catch(() => {});
        await loc.dispatchEvent("change").catch(() => {});
        await loc.dispatchEvent("blur").catch(() => {});
      }

      const verifiedVal = await loc.inputValue().catch(() => "");
      if (verifiedVal.trim().toLowerCase() === String(email).trim().toLowerCase()) {
        console.log(`[Slot ${slot}] (${email}) Filled and verified Email="${verifiedVal}"`);
        return found.scope;
      }
    }
    await page.waitForTimeout(300);
  }

  throw new Error(`Email input could not be filled or verified for ${email}`);
}

async function selectCountryOption(scope, countryObj, email, slot) {
  const loc = await pickFieldInScope(scope, COUNTRY_SELECTORS);
  if (!loc) {
    console.log(`[Slot ${slot}] (${email}) Country dropdown not found`);
    return false;
  }

  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const code = typeof countryObj === "string" ? countryObj : countryObj && countryObj.code;
  const label = typeof countryObj === "object" ? countryObj && countryObj.label : "";

  const optionMeta = await loc
    .evaluate(
      (el, { targetCode, targetLabel }) => {
        const opts = Array.from(el.options || []).filter((o) => o.value && o.value.trim());
        if (!opts.length) return null;
        let match = null;
        if (targetCode) {
          match = opts.find((o) => o.value.toLowerCase() === String(targetCode).toLowerCase());
        }
        if (!match && targetLabel) {
          match = opts.find((o) =>
            o.textContent.trim().toLowerCase().includes(String(targetLabel).toLowerCase())
          );
        }
        const picked = match || opts[Math.floor(Math.random() * opts.length)];
        return { value: picked.value, text: picked.textContent.trim() };
      },
      { targetCode: code, targetLabel: label }
    )
    .catch(() => null);

  if (!optionMeta) return false;

  await loc.selectOption(optionMeta.value).catch(async () => {
    await loc
      .evaluate((el, val) => {
        el.value = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new Event("blur", { bubbles: true }));
      }, optionMeta.value)
      .catch(() => {});
  });

  console.log(`[Slot ${slot}] (${email}) Selected Country="${optionMeta.value} (${optionMeta.text})"`);
  return true;
}

async function selectIndustryOption(scope, preferredIndustry, email, slot) {
  const loc = await pickFieldInScope(scope, INDUSTRY_SELECTORS);
  if (!loc) {
    console.log(`[Slot ${slot}] (${email}) Industry dropdown not found`);
    return false;
  }

  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const chosenValue = await loc
    .evaluate((el, pref) => {
      const opts = Array.from(el.options || []).filter((o) => o.value && o.value.trim());
      if (!opts.length) return null;
      let match = null;
      if (pref) {
        const normPref = String(pref).toLowerCase().replace(/&/g, "and");
        match = opts.find((o) => {
          const v = o.value.toLowerCase().replace(/&/g, "and");
          const t = o.textContent.trim().toLowerCase().replace(/&/g, "and");
          return v === normPref || t === normPref || v.includes(normPref) || normPref.includes(v);
        });
      }
      const picked = match || opts[Math.floor(Math.random() * opts.length)];
      return picked.value;
    }, preferredIndustry)
    .catch(() => null);

  if (!chosenValue) return false;

  await loc.selectOption(chosenValue).catch(async () => {
    await loc
      .evaluate((el, val) => {
        el.value = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new Event("blur", { bubbles: true }));
      }, chosenValue)
      .catch(() => {});
  });

  console.log(`[Slot ${slot}] (${email}) Selected Industry="${chosenValue}"`);
  return true;
}

async function handleConsentAndTopics(scope, email, slot) {
  await scope.waitForTimeout(1000).catch(() => {});

  const optIn = scope.locator("#systemOptInForEmail").first();
  if ((await optIn.count().catch(() => 0)) > 0) {
    const isVis = await optIn.isVisible().catch(() => false);
    if (isVis && !(await optIn.isChecked().catch(() => false))) {
      await optIn.check({ force: true, timeout: 5000 }).catch(() => {});
      await optIn.dispatchEvent("change").catch(() => {});
      console.log(`[Slot ${slot}] (${email}) Checked #systemOptInForEmail`);
    }
  }

  const blankConsent = scope.locator("#emailBlankConsentStatus").first();
  if ((await blankConsent.count().catch(() => 0)) > 0) {
    const isVis = await blankConsent.isVisible().catch(() => false);
    if (isVis && !(await blankConsent.isChecked().catch(() => false))) {
      await blankConsent.check({ force: true, timeout: 5000 }).catch(() => {});
      await blankConsent.dispatchEvent("change").catch(() => {});
      console.log(`[Slot ${slot}] (${email}) Checked #emailBlankConsentStatus`);
    }
  }

  const topicsContainer = scope.locator("#form_topics").first();
  if ((await topicsContainer.count().catch(() => 0)) > 0) {
    const containerVis = await topicsContainer.isVisible().catch(() => false);
    if (containerVis) {
      let anyChecked = false;
      for (const topicId of ["#Promotional", "#Informational", "#EventsTraining"]) {
        const cb = scope.locator(topicId).first();
        if ((await cb.count().catch(() => 0)) > 0 && (await cb.isVisible().catch(() => false))) {
          if (!(await cb.isChecked().catch(() => false))) {
            await cb.check({ force: true, timeout: 5000 }).catch(() => {});
            await cb.dispatchEvent("change").catch(() => {});
            console.log(`[Slot ${slot}] (${email}) Checked topic ${topicId}`);
          }
          if (await cb.isChecked().catch(() => false)) {
            anyChecked = true;
          }
        }
      }
      if (!anyChecked) {
        const firstTopic = scope.locator("#form_topics input[type='checkbox']").first();
        if ((await firstTopic.count().catch(() => 0)) > 0) {
          await firstTopic.check({ force: true, timeout: 5000 }).catch(() => {});
          console.log(`[Slot ${slot}] (${email}) Checked fallback marketing topic`);
        }
      }
    }
  }
}

async function fillAllFormFields(page, targetUrl, options, slot) {
  const { email, firstName, lastName, companyName, noCompanyName, country, industry } = options;

  await ensureOnTargetPage(page, targetUrl, email, slot);

  let formScope = await waitForFormScope(page, 45000);
  if (!formScope) {
    throw new Error("Cat e-News form fields never became visible on page or inside iframes");
  }

  await fillTextField(formScope, FIRST_NAME_SELECTORS, firstName, "First Name", email, slot);
  await fillTextField(formScope, LAST_NAME_SELECTORS, lastName, "Last Name", email, slot);

  if (noCompanyName) {
    const noCo = await pickFieldInScope(formScope, NO_COMPANY_SELECTORS);
    if (noCo) {
      await noCo.check({ force: true }).catch(() => {});
      console.log(`[Slot ${slot}] (${email}) Checked noCompanyName`);
    }
  } else {
    await fillTextField(
      formScope,
      COMPANY_NAME_SELECTORS,
      companyName,
      "Business Name",
      email,
      slot
    );
  }

  await selectCountryOption(formScope, country, email, slot);
  await page.waitForTimeout(500).catch(() => {});

  if (await ensureOnTargetPage(page, targetUrl, email, slot)) {
    formScope = await waitForFormScope(page, 45000);
    if (!formScope) {
      throw new Error("Cat e-News form fields did not reappear after redirect recovery");
    }
    await fillTextField(formScope, FIRST_NAME_SELECTORS, firstName, "First Name", email, slot);
    await fillTextField(formScope, LAST_NAME_SELECTORS, lastName, "Last Name", email, slot);
    if (!noCompanyName) {
      await fillTextField(
        formScope,
        COMPANY_NAME_SELECTORS,
        companyName,
        "Business Name",
        email,
        slot
      );
    }
    await selectCountryOption(formScope, country, email, slot);
    await page.waitForTimeout(500).catch(() => {});
  }

  await selectIndustryOption(formScope, industry, email, slot);
  await page.waitForTimeout(300).catch(() => {});

  const emailScope = await fillAndVerifyEmail(page, formScope, email, slot, 15000);
  const activeScope = emailScope || formScope;

  await handleConsentAndTopics(activeScope, email, slot);
  return activeScope;
}

async function clickFormSubmit(page, activeScope, email, slot) {
  const submitFound = await pickFieldAcrossPageAndFrames(page, activeScope, SUBMIT_SELECTORS);
  const submitBtn = submitFound && submitFound.locator;
  if (!submitBtn) {
    throw new Error(`Submit button not found (tried: ${SUBMIT_SELECTORS.join(", ")})`);
  }
  await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
  await submitBtn.click({ timeout: 10000 }).catch(async () => {
    await submitBtn.click({ force: true, timeout: 10000 });
  });
  console.log(`[Slot ${slot}] Clicked Submit for ${email}.`);
  return submitBtn;
}

async function waitForHumanChallenge(page, email, slot, opts = {}) {
  const {
    timeoutMs = 10 * 60 * 1000,
    label = "on the page",
    watchOutcome = false,
    baselineNorm = "",
  } = opts;

  if (await hasRateLimit(page)) {
    const { html } = await collectAllTextAndHtml(page);
    console.log(`[Slot ${slot}] (${email}) "${RATE_LIMIT_TEXT}" detected (${label}); stopping wait.`);
    return {
      present: false,
      solved: false,
      timedOut: false,
      kind: null,
      outcome: { ok: false, reason: "rate_limited", message: RATE_LIMIT_TEXT, html },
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
    const [{ combinedText, html }, visibleValidationErrors] = await Promise.all([
      collectAllTextAndHtml(page),
      getVisibleValidationErrors(page),
    ]);
    const norm = normalizeText(combinedText);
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
      const result = classifyPageText(norm, baselineNorm, htmlNorm, visibleValidationErrors);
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
  const { quiet = false, targetUrl = PAGE_URL, fillOptions = null } = opts;
  const startedAt = Date.now();
  let hinted = false;
  let leftENews = false;
  let currentBaseline = baselineNorm;
  let currentScope = null;
  let refilledOnReturn = false;

  while (Date.now() - startedAt < timeoutMs) {
    const curUrl = page.url();
    if (isRedirectedOffENews(curUrl, targetUrl)) {
      leftENews = true;
    } else if (leftENews && fillOptions && !refilledOnReturn && isOnENewsPage(curUrl, targetUrl)) {
      refilledOnReturn = true;
      console.log(
        `[Slot ${slot}] (${email}) Returned to e-News page (${curUrl}); re-filling and submitting...`
      );
      await page.waitForTimeout(800).catch(() => {});
      currentScope = await fillAllFormFields(page, targetUrl, fillOptions, slot);
      const { combinedText: freshBase } = await collectAllTextAndHtml(page);
      currentBaseline = normalizeText(freshBase);
      await clickFormSubmit(page, currentScope, email, slot);
    }

    const [{ combinedText, html }, visibleValidationErrors] = await Promise.all([
      collectAllTextAndHtml(page),
      getVisibleValidationErrors(page),
    ]);
    const norm = normalizeText(combinedText);
    const htmlNorm = normalizeText(html);

    const result = classifyPageText(norm, currentBaseline, htmlNorm, visibleValidationErrors);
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

  const { html } = await collectAllTextAndHtml(page);
  return {
    ok: false,
    reason: "timeout",
    message: `"${SUCCESS_TEXT}" not seen within ${Math.round(timeoutMs / 1000)}s`,
    html,
  };
}

async function finalizeOutcome(page, outcome, { slot, email, snapshotHtml, keepOpenMs }) {
  if (snapshotHtml) {
    const outPath = path.join(__dirname, "screenShots", `last-run-cat-slot-${slot}.html`);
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

async function CatENewsRunner(email, slot = 0, options = {}) {
  const entry = createRandomEntry(email);
  const {
    headless = false,
    firstName = entry.firstName,
    lastName = entry.lastName,
    companyName = entry.companyName,
    noCompanyName = false,
    country = entry.country,
    industry = entry.industry,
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

  const fillOptions = {
    email,
    firstName,
    lastName,
    companyName,
    noCompanyName,
    country,
    industry,
  };

  const userDataDir = path.join(__dirname, "ChromProfiles", `chrome-profile-cat-${slot}`);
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
      const cookieHost = new globalThis.URL(url).hostname;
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
      const { html } = await collectAllTextAndHtml(page);
      const outcome = {
        ok: false,
        reason: "rate_limited",
        message: RATE_LIMIT_TEXT,
        html,
      };
      return await finalizeOutcome(page, outcome, { slot, email, snapshotHtml, keepOpenMs });
    }

    let activeScope = await fillAllFormFields(page, url, fillOptions, slot);
    const { combinedText: baselineText } = await collectAllTextAndHtml(page);
    const baselineNorm = normalizeText(baselineText);

    let submitBtn = await clickFormSubmit(page, activeScope, email, slot);

    await page.waitForTimeout(3000);

    if (await ensureOnTargetPage(page, url, email, slot)) {
      activeScope = await fillAllFormFields(page, url, fillOptions, slot);
      submitBtn = await clickFormSubmit(page, activeScope, email, slot);
      await page.waitForTimeout(3000);
    }

    const postChallenge = await waitForHumanChallenge(page, email, slot, {
      timeoutMs: challengeTimeoutMs,
      label: "after clicking Submit",
      watchOutcome: true,
      baselineNorm,
    });

    let outcome = postChallenge.outcome;

    if (!outcome) {
      if (resubmitAfterChallenge && postChallenge.present && postChallenge.solved) {
        const settled = await waitForOutcome(page, baselineNorm, 6000, email, slot, {
          quiet: true,
          targetUrl: url,
          fillOptions,
        });

        if (settled.ok || settled.reason === "error" || settled.reason === "rate_limited") {
          outcome = settled;
        } else {
          if (await ensureOnTargetPage(page, url, email, slot)) {
            activeScope = await fillAllFormFields(page, url, fillOptions, slot);
          }
          const againFound = await pickFieldAcrossPageAndFrames(page, activeScope, SUBMIT_SELECTORS);
          const again = (againFound && againFound.locator) || submitBtn;
          if (again) {
            await again.click({ force: true }).catch(() => {});
            console.log(`[Slot ${slot}] Clicked Submit again after CAPTCHA was solved.`);
          }
          outcome = await waitForOutcome(page, baselineNorm, resultTimeoutMs, email, slot, {
            targetUrl: url,
            fillOptions,
          });
        }
      } else {
        outcome = await waitForOutcome(page, baselineNorm, resultTimeoutMs, email, slot, {
          targetUrl: url,
          fillOptions,
        });
      }
    }

    shouldClose = closeBrowserOnExit || Boolean(outcome && outcome.ok);
    return await finalizeOutcome(page, outcome, { slot, email, snapshotHtml, keepOpenMs });
  } catch (err) {
    console.error(`[Slot ${slot}] CatENewsRunner error for ${email}:`, err);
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
    nameofnewsletter: nameofnewsletter || "Cat e-News (Let's Do The Work)",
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

async function runCatSubscription(email, slot = 1, options = {}) {
  const resolvedSlot = Number.isInteger(slot) ? slot : Number.parseInt(slot, 10) || 1;
  const nameofnewsletter = options.nameofnewsletter || "Cat e-News (Let's Do The Work)";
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
    const outcome = await CatENewsRunner(email, resolvedSlot, options);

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
      (rateLimitLine &&
        rateLimitLine.replace(/^.*?(?:Rate limit hit:|Rate limit exceeded)\s*:?\s*/, "").trim()) ||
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
        "Unknown error during Cat e-News subscription";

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
  const email = emailArg || process.env.SUBSCRIBE_EMAIL || "you@gmail.com";
  const slot = Number.parseInt(slotArg, 10) || 1;

  runCatSubscription(email, slot, { snapshotHtml: true })
    .then((result) => {
      console.log("Standard response:", result);
      process.exitCode = result.status === "success" ? 0 : 1;
    })
    .catch((err) => {
      console.error("runCatSubscription error:", err);
      process.exitCode = 1;
    });
}

module.exports = CatENewsRunner;
module.exports.CatENewsRunner = CatENewsRunner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runCatSubscription = runCatSubscription;
module.exports.createRandomEntry = createRandomEntry;
module.exports.loadCookiesTxt = loadCookiesTxt;
module.exports.normalizeText = normalizeText;
module.exports.detectChallenge = detectChallenge;