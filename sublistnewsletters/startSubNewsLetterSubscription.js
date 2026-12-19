const fs = require("fs");
const path = require("path");
const readline = require("readline");

const { runAlJazeeraSubscription } = require("./aljazeera");
const { runAxiosSubscription } = require("./axios");
const { runConvertKitSubscription } = require("./chrisguillebeau");
const { runBrainFoodSubscription } = require("./fs.blog");
const { runIsealSubscription } = require("./isealalliance");
const { runRedefSubscription } = require("./redef");
const { runSidebarSubscription } = require("./sideio");
const { runTheHereticSubscription } = require("./theheretic");
const { runBeehiivSubscription } = require("./wright-on-leadership");
const { runWsjSubscription } = require("./wsj");

const RESULTS_DIR = path.join(__dirname, "subResults");
const OK_FILE = path.join(RESULTS_DIR, "okNewSubs.json");
const FAILED_FILE = path.join(RESULTS_DIR, "failedNewSubs.json");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Registry of every newsletter. Each entry wraps the real runner so they all
 * share the same signature: run(email, slot) => standard response object.
 * Runners that don't use a Chrome profile (slot) simply ignore it.
 */
 
const firstNames = [
  "Liam", "Noah", "Oliver", "Elijah", "Lucas", "Mason", "Logan", "Ethan",
  "Aiden", "Mateo", "Sofia", "Mia", "Amelia", "Harper", "Evelyn", "Luna",
  "Camila", "Aria", "Nora", "Chloe"
];

function getRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const NEWSLETTERS = [
  {
    name: "Al Jazeera",
    run: (email, slot) =>
      runAlJazeeraSubscription(email, slot, {
        selectAll: true,
        nameofnewsletter: "All Al Jazeera Newsletters",
      }),
  },
  { name: "Axios Pro Rata", run: (email, slot) => runAxiosSubscription(email, slot) },
  {
    name: "Chris Guillebeau",
    browser: false, // API only, does not open Chrome
    run: (email) => runConvertKitSubscription(email, getRandomItem(firstNames)), // no slot
  },
  { name: "Sunday Brain Food", run: (email, slot) => runBrainFoodSubscription(email, slot) },
  { name: "ISEAL Alliance", run: (email, slot) => runIsealSubscription(email, slot) },
  {
    name: "Redef",
    run: (email, slot) =>
      runRedefSubscription(email, slot, {
        waitForRecaptchaBeforeClick: true,
        nameofnewsletter: "Redef",
        topics: { media: true, fashion: true, sports: true, music: true, tech: true },
      }),
  },
  { name: "Sidebar", browser: false, run: (email) => runSidebarSubscription(email) }, // no slot
  { name: "The Heretic", browser: false, run: (email) => runTheHereticSubscription(email) }, // no slot
  {
    name: "Wright on Leadership",
    run: (email, slot) => runBeehiivSubscription(email, slot, { snapshotHtml: true , closeBrowserOnExit: false }),
  },
  {
    name: "WSJ Newsletter (502)",
    run: (email, slot) =>
      runWsjSubscription(email, slot, {
        newsletterId: "502",
        includeMarketing: true,
        snapshotHtml: true,
      }),
  },
];

// ---------------------------------------------------------------- helpers

async function readEmails(file) {
  const rl = readline.createInterface({
    input: fs.createReadStream(file, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });
  const emails = [];
  const seen = new Set();
  for await (const line of rl) {
    const email = line.replace(/^\uFEFF/, "").trim();
    if (!email || email.startsWith("#")) continue; // skip blanks / comments
    const key = email.toLowerCase();
    if (seen.has(key)) continue; // skip duplicates
    seen.add(key);
    emails.push(email);
  }
  return emails;
}

function withTimeout(promise, ms, label) {
  if (!ms) return promise;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms (${label})`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function selectNewslettersForEmail(emailIndex, perEmail, emailsPerNewsletterGroup, shuffle) {
  if (shuffle) return shuffled(NEWSLETTERS).slice(0, perEmail);

  const groupIndex = Math.floor(emailIndex / emailsPerNewsletterGroup);
  const firstNewsletterIndex = (groupIndex * perEmail) % NEWSLETTERS.length;
  return Array.from(
    { length: perEmail },
    (_, offset) => NEWSLETTERS[(firstNewsletterIndex + offset) % NEWSLETTERS.length]
  );
}

/** Make every runner's output look the same and catch false "successes". */
function normalizeResult(raw, email, newsletterName) {
  const res = raw && typeof raw === "object" ? { ...raw } : {};
  let status = res.status === "success" ? "success" : "error";
  let message = typeof res.message === "string" ? res.message : String(res.message ?? "");

  // ConvertKit sometimes returns status "success" with message "error"
  if (status === "success" && message.trim().toLowerCase() === "error") {
    status = "error";
  }
  // The Heretic returned an undecoded/binary body, so success can't be verified
  if (status === "success" && /[\x00-\x08\x0E-\x1F\uFFFD]/.test(message)) {
    status = "error";
    message = "Unreadable (binary) response - subscription could not be verified";
  }

  return {
    email: res.email || email,
    status,
    message,
    nameofnewsletter: res.nameofnewsletter || newsletterName,
  };
}

// ------------------------------------------------------------------- main

/**
 * @param {string} emailsFile            path to a txt file, one email per line
 * @param {number} newslettersPerEmail   how many newsletters each email is sent to
 * @param {number} concurrency           how many runners execute at the same time
 * @param {object} [options]
 * @param {number} [options.emailsPerNewsletterGroup] number of consecutive emails assigned to each newsletter group
 * @param {number} [options.firstSlot=1]       first Chrome profile number to use
 * @param {boolean} [options.shuffle=false]    pick random newsletters per email
 *                                             (default: first N in registry order)
 * @param {number} [options.taskTimeoutMs=180000]  per-task timeout (0 = off)
 * @param {number} [options.delayMs=0]         pause between one batch and the next
 * @param {(progress: object) => void} [options.onProgress]
 * @param {() => boolean} [options.shouldCancel] stop before starting more tasks when true
 * @returns {Promise<{success: object[], failed: object[], cancelled: object[]}>}
 */
async function startSubNewsLetterSubscription(
  emailsFile,
  newslettersPerEmail = 1,
  concurrency = 1,
  options = {}
) {
  const {
    emailsPerNewsletterGroup = Number.MAX_SAFE_INTEGER,
    firstSlot = 1,
    shuffle = false,
    taskTimeoutMs = 180000,
    delayMs = 0,
    launchStaggerMs = 1000,
    onProgress,
    shouldCancel,
  } = options;
  if (!Number.isSafeInteger(emailsPerNewsletterGroup) || emailsPerNewsletterGroup < 1) {
    throw new RangeError("emailsPerNewsletterGroup must be a positive safe integer");
  }
  const reportProgress = typeof onProgress === "function" ? onProgress : () => {};
  const isCancellationRequested = typeof shouldCancel === "function" ? shouldCancel : () => false;

  // Reset ./subResults on every run
  fs.rmSync(RESULTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const success = [];
  const failed = [];
  const cancelled = [];
  const flush = () => {
    fs.writeFileSync(OK_FILE, JSON.stringify(success, null, 2));
    fs.writeFileSync(FAILED_FILE, JSON.stringify(failed, null, 2));
  };
  flush();

  let perEmail = Math.floor(Number(newslettersPerEmail)) || 1;
  if (perEmail > NEWSLETTERS.length) {
    console.warn(
      `Requested ${perEmail} newsletters per email but only ${NEWSLETTERS.length} exist; using ${NEWSLETTERS.length}.`
    );
    perEmail = NEWSLETTERS.length;
  }
  perEmail = Math.max(1, perEmail);

  // Build the task queue: one task = (email, newsletter)
  const emails = await readEmails(emailsFile);
  const queue = [];
  for (const [emailIndex, email] of emails.entries()) {
    if (!EMAIL_RE.test(email)) {
      failed.push({
        email,
        status: "error",
        message: "Invalid email address (skipped)",
        nameofnewsletter: null,
      });
      continue;
    }
    const picked = selectNewslettersForEmail(
      emailIndex,
      perEmail,
      emailsPerNewsletterGroup,
      shuffle
    );
    for (const newsletter of picked) queue.push({ email, newsletter });
  }
  flush();

  const recordTotals = new Map();
  for (const result of failed) {
    recordTotals.set(result.email, 1);
  }
  for (const task of queue) {
    recordTotals.set(task.email, (recordTotals.get(task.email) || 0) + 1);
  }

  const total = queue.length + failed.length;
  let done = 0;
  reportProgress({
    type: "initialized",
    completed: 0,
    total,
    records: Array.from(recordTotals, ([email, recordTotal]) => ({
      email,
      total: recordTotal,
    })),
  });
  for (const result of failed) {
    done++;
    reportProgress({ type: "completed", completed: done, total, result });
  }

  function markCancelled(task) {
    const result = {
      email: task.email,
      status: "cancelled",
      message: "Cancelled before task started",
      nameofnewsletter: task.newsletter.name,
    };
    cancelled.push(result);
    done++;
    reportProgress({ type: "completed", completed: done, total, result });
    console.log(
      `[${done}/${total}] CANCELLED ${task.email} -> ${task.newsletter.name}`
    );
  }

  // Runs ONE task on ONE slot (Chrome profile).
  async function runTask(task, slot) {
    if (isCancellationRequested()) {
      markCancelled(task);
      return;
    }

    const { email, newsletter } = task;
    reportProgress({ type: "started", email });
    console.log(`[Slot ${slot}] START ${email} -> ${newsletter.name}`);

    let result;
    try {
      const raw = await withTimeout(
        newsletter.run(email, slot),
        taskTimeoutMs,
        `${newsletter.name} / ${email}`
      );
      result = normalizeResult(raw, email, newsletter.name);
    } catch (err) {
      result = {
        email,
        status: "error",
        message: err && err.message ? err.message : String(err),
        nameofnewsletter: newsletter.name,
      };
    }

    (result.status === "success" ? success : failed).push(result);
    flush();
    done++;
    reportProgress({ type: "completed", completed: done, total, result });
    console.log(
      `[${done}/${total}] [Slot ${slot}] ${result.status.toUpperCase()} ${email} -> ${result.nameofnewsletter}`
    );
  }

  // BATCH MODE: take N tasks (N = concurrency), open N Chrome windows,
  // wait until ALL N are finished, and only then start the next N.
  // Slots are fixed per position in the batch (firstSlot, firstSlot+1, ...),
  // so two tasks never use the same Chrome profile at the same time.
  const batchSize = Math.max(1, Math.floor(Number(concurrency)) || 1);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Newsletters that don't open Chrome are run separately, so every Chrome
  // batch is full: N tasks = N windows, each on its own slot.
  const browserQueue = queue.filter((t) => t.newsletter.browser !== false);
  const apiQueue = queue.filter((t) => t.newsletter.browser === false);

  async function runInBatches(list, label) {
    let batchNumber = 0;
    while (list.length > 0) {
      if (isCancellationRequested()) {
        for (const task of list.splice(0)) markCancelled(task);
        return;
      }

      const batch = list.splice(0, batchSize);
      batchNumber++;
      console.log(
        `\n--- ${label} batch ${batchNumber}: ${batch.length} task(s) at the same time, waiting for all to finish ---`
      );

      await Promise.all(
        batch.map(async (task, i) => {
          // tiny stagger so Chrome profiles don't collide while launching
          if (launchStaggerMs > 0 && i > 0) await sleep(i * launchStaggerMs);
          return runTask(task, firstSlot + i); // slot = position in batch
        })
      );

      if (delayMs > 0 && list.length > 0) await sleep(delayMs);
    }
  }

  await runInBatches(browserQueue, "Chrome");
  await runInBatches(apiQueue, "No-browser");

  flush();
  return { success, failed, cancelled };
}

module.exports = {
  startSubNewsLetterSubscription,
  NEWSLETTERS,
  selectNewslettersForEmail,
};

// ======================= EDIT YOUR SETTINGS HERE =======================
const EMAILS_FILE = path.join(__dirname, "emails.txt"); // emails file (same folder)
const NEWSLETTERS_PER_EMAIL = 5; // how many newsletters each email is subscribed to
const CONCURRENCY = 3; // how many Chrome windows open at the same time
// =======================================================================

// Runs only when you do:  node startSubNewsLetterSubscription.js
// (does nothing if another file just require()s this one)
if (require.main === module) {
  startSubNewsLetterSubscription(EMAILS_FILE, NEWSLETTERS_PER_EMAIL, CONCURRENCY)
    .then((res) => {
      console.log(
        `\nDone. success: ${res.success.length}, failed: ${res.failed.length}, cancelled: ${res.cancelled.length}`
      );
    })
    .catch((err) => {
      console.error("Run failed:", err);
      process.exit(1);
    });
}