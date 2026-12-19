const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const URL = "https://isealalliance.org/form/sign-up-to-our-newsletter";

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

const countries = [
  "Albania", "Algeria", "Andorra", "Angola", "Argentina", "Armenia", "Australia",
  "Austria", "Azerbaijan", "Bahrain", "Bangladesh", "Belgium", "Belize", "Benin",
  "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Bulgaria", "Burkina Faso",
  "Cambodia", "Cameroon", "Canada", "Chile", "China", "Colombia", "Costa Rica",
  "Croatia", "Cyprus", "Czechia", "Denmark", "Dominican Republic", "Ecuador", "Egypt",
  "El Salvador", "Estonia", "Ethiopia", "Finland", "France", "Georgia", "Germany",
  "Ghana", "Greece", "Guatemala", "Honduras", "Hungary", "Iceland", "India",
  "Indonesia", "Ireland", "Israel", "Italy", "Jamaica", "Japan", "Jordan",
  "Kazakhstan", "Kenya", "Kuwait", "Latvia", "Lebanon", "Lithuania", "Luxembourg",
  "Madagascar", "Malaysia", "Mali", "Malta", "Mexico", "Moldova", "Monaco",
  "Mongolia", "Montenegro", "Morocco", "Mozambique", "Namibia", "Nepal", "Netherlands",
  "New Zealand", "Nicaragua", "Nigeria", "North Macedonia", "Norway", "Oman",
  "Pakistan", "Panama", "Paraguay", "Peru", "Philippines", "Poland", "Portugal",
  "Qatar", "Romania", "Rwanda", "Saudi Arabia", "Senegal", "Serbia", "Singapore",
  "Slovakia", "Slovenia", "South Africa", "South Korea", "Spain", "Sri Lanka",
  "Sweden", "Switzerland", "Tanzania", "Thailand", "Tunisia", "Turkey", "Uganda",
  "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay",
  "Uzbekistan", "Venezuela", "Vietnam", "Zambia", "Zimbabwe"
];

function getRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function createRandomEntry(email) {
  return {
    email,
    firstName: getRandomItem(firstNames),
    lastName: getRandomItem(lastNames),
    organisation: "Private sector",
    country: getRandomItem(countries),
  };
}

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

async function Runner(email, slot = 0) {
  const data = createRandomEntry(email);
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

    const cookiesPath = path.join(__dirname, "isealallianceCookies.txt");
    const cookies = loadCookiesTxt(cookiesPath, "isealalliance.org");
    if (cookies.length) await context.addCookies(cookies);
    console.log(`[Slot ${slot}] Loaded ${cookies.length} cookies for ${email}`);

    const page = context.pages()[0] || (await context.newPage());
    await page.goto(URL, { waitUntil: "domcontentloaded" });

    try {
      await page.waitForSelector("#edit-email", { timeout: 5000 });
    } catch {
      console.log(`[Slot ${slot}] Verification or block page showing for ${email}. Complete it in Chrome...`);
      await page.waitForSelector("#edit-email", { timeout: 5 * 60 * 1000 });
    }

    await page.fill("#edit-email", data.email);
    await page.fill("#edit-first-name", data.firstName);
    await page.fill("#edit-last-name", data.lastName);

    await page.selectOption("#edit-organisation", { label: data.organisation }, { force: true });
    await page.selectOption("#edit-country", { label: data.country }, { force: true });

    const box = page.locator("#edit-latest-news-and-updates");
    if (!(await box.isChecked())) {
      await page.locator('label[for="edit-latest-news-and-updates"]').click({ force: true });

      if (!(await box.isChecked())) {
        await box.evaluate(el => {
          el.checked = true;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
    }

    await page.waitForTimeout(6000);
    await page.click("#edit-actions-submit");
    console.log(`[Slot ${slot}] Submitted ${email}. Waiting for confirmation/captcha...`);

    try {
      await page.waitForSelector(".messages, .webform-confirmation, .messages--error", { timeout: 60000 });
      const msg = (await page.locator(".messages, .webform-confirmation, .messages--error").first().innerText()).trim();
      console.log(`[Slot ${slot}] (${email}) Page message:`, msg);
    } catch {
      console.log(`[Slot ${slot}] (${email}) No message detected automatically within 60s.`);
    }
  } finally {
    if (context) {
      await context.close();
    }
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

async function runIsealSubscription(email, slot = 0, options = {}) {
  const { nameofnewsletter = "ISEAL Alliance Newsletter" } = options;
  const logs = [];
  const origLog = console.log;

  console.log = (...args) => {
    const line = args.join(" ");
    logs.push(line);
    origLog(...args);
  };

  try {
    await Runner(email, slot);

    const pageMsgLine = logs.find((l) => l.includes("Page message:"));
    if (pageMsgLine) {
      const msg = pageMsgLine.split("Page message:")[1]?.trim() || "";
      const isError = /error|invalid|required|already subscribed|problem|failed/i.test(msg);
      return buildStandardResponse({
        email,
        status: isError ? "error" : "success",
        message: msg || (isError ? "Subscription error." : "Subscribed successfully."),
        nameofnewsletter,
      });
    }

    return buildStandardResponse({
      email,
      status: "error",
      message: "No message detected automatically within 60s.",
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

module.exports = Runner;
module.exports.Runner = Runner;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runIsealSubscription = runIsealSubscription;