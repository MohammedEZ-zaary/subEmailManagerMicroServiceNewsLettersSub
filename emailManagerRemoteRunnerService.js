require("dotenv").config();
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fsSync = require("fs");
const fs = require("fs").promises;
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const {startSubNewsLetterSubscription , NEWSLETTERS} = require("./sublistnewsletters/startSubNewsLetterSubscription");
const actionRunnerRouter = require("./actionRunner");

const app = express();
app.use(cors());
app.use(express.json());
const execFileAsync = promisify(execFile);

const { UNAME, PASS,WORKERTAG, PORT = 3000 } = process.env;
const EMAILS_FILE = path.join(__dirname, "sublistnewsletters", "emails.txt");
const JOB_HISTORY_FILE = path.join(__dirname, "sublistnewsletters", "newsletterJobLog.json");
const FILES_ROOT = path.resolve(process.env.FILES_ROOT || __dirname);
const DEFAULT_ABSOLUTE_PATH = process.env.ABSOLUTE_PATH || null;
const PYTHON_EXECUTABLE = process.env.PYTHON_EXECUTABLE || "python";
const ACTION_VALIDATOR_FILE = path.join(__dirname, "testSemulate", "setup_n8.py");
const MAX_JOB_HISTORY = 100;

if (!UNAME || !PASS || !WORKERTAG) {
  console.error("Missing UNAME, PASS, or WORKERTAG in .env file");
  process.exit(1);
}

// ---------- Token store (in memory) ----------
const TOKEN_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days
const tokens = new Map(); // token -> expiry timestamp
const subscriptionJobs = new Map();
let activeSubscriptionJobId = null;
let jobHistoryCache;

function safeEqual(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function sendJson(res, status, body) {
  return res.status(status).json({ ...body, workerTag: WORKERTAG });
}

function filesRequestError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function isPathWithin(root, target) {
  const relativePath = path.relative(root, target);
  return (
    relativePath === "" ||
    (relativePath !== ".." &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

async function resolveFilesDirectory(absolutePath) {
  if (typeof absolutePath !== "string" || !path.isAbsolute(absolutePath)) {
    throw filesRequestError(400, "absolutePath must be an absolute directory path");
  }

  const [allowedRoot, requestedDirectory] = await Promise.all([
    fs.realpath(FILES_ROOT),
    fs.realpath(path.resolve(absolutePath)),
  ]);
  if (!isPathWithin(allowedRoot, requestedDirectory)) {
    throw filesRequestError(403, "absolutePath is outside the configured FILES_ROOT");
  }

  const stats = await fs.stat(requestedDirectory);
  if (!stats.isDirectory()) {
    throw filesRequestError(400, "absolutePath must point to a directory");
  }

  return requestedDirectory;
}

async function resolveContainedFile(directory, ...segments) {
  const requestedFile = path.resolve(directory, ...segments);
  if (!isPathWithin(directory, requestedFile)) {
    throw filesRequestError(403, "Requested file is outside absolutePath");
  }

  const actualFile = await fs.realpath(requestedFile);
  if (!isPathWithin(directory, actualFile)) {
    throw filesRequestError(403, "Requested file resolves outside absolutePath");
  }
  const stats = await fs.stat(actualFile);
  if (!stats.isFile()) {
    throw filesRequestError(400, "Requested path is not a file");
  }
  return actualFile;
}

function readJobHistory() {
  if (jobHistoryCache) return jobHistoryCache;

  try {
    const history = JSON.parse(fsSync.readFileSync(JOB_HISTORY_FILE, "utf8"));
    if (!Array.isArray(history)) {
      throw new Error("Newsletter job log must contain a JSON array");
    }
    jobHistoryCache = history;
    return jobHistoryCache;
  } catch (error) {
    if (error.code === "ENOENT") {
      jobHistoryCache = [];
      return jobHistoryCache;
    }
    throw error;
  }
}

function writeJobHistory(history) {
  const tempFile = `${JOB_HISTORY_FILE}.tmp`;
  fsSync.writeFileSync(tempFile, JSON.stringify(history, null, 2), "utf8");
  fsSync.renameSync(tempFile, JOB_HISTORY_FILE);
  jobHistoryCache = history;
}

function persistJob(job) {
  job.updatedAt = new Date().toISOString();
  const history = readJobHistory().slice();
  const snapshot = {
    jobId: job.jobId,
    workerTag: WORKERTAG,
    status: job.status,
    cancelRequested: job.cancelRequested,
    completed: job.completed,
    total: job.total,
    emailRecords: job.emailRecords,
    results: job.results,
    result: job.result,
    error: job.error,
    persistenceError: job.persistenceError,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
  const existingIndex = history.findIndex((entry) => entry.jobId === job.jobId);
  if (existingIndex === -1) {
    history.push(snapshot);
  } else {
    history[existingIndex] = snapshot;
  }
  writeJobHistory(history.slice(-MAX_JOB_HISTORY));
}

function persistJobSafely(job) {
  job.persistenceError = null;
  try {
    persistJob(job);
  } catch (error) {
    job.persistenceError = error.message || String(error);
    console.error(`Failed to persist newsletter job ${job.jobId}:`, error);
  }
}

function markInterruptedJobs() {
  const history = readJobHistory();
  let changed = false;
  for (const job of history) {
    if (["queued", "running", "cancelling"].includes(job.status)) {
      job.status = "interrupted";
      job.error = "Service restarted before the job finished";
      job.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) writeJobHistory(history.slice(-MAX_JOB_HISTORY));
}

try {
  markInterruptedJobs();
} catch (error) {
  console.error("Failed to load or recover the newsletter job log:", error);
  process.exit(1);
}

// ---------- Auth middleware ----------
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token || !tokens.has(token)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }
  if (tokens.get(token) < Date.now()) {
    tokens.delete(token);
    return sendJson(res, 401, { error: "Token expired, please login again" });
  }
  next();
}

// ---------- API 1: Auth ----------
app.post("/auth", (req, res) => {
  const { uname, password } = req.body || {};
  console.log(`Auth attempt with username: ${uname} , ${UNAME} and password: ${password} , ${PASS}`);
  if (!uname || !password) {
    return sendJson(res, 400, { error: "username and password are required" });
  }

  const validUser = safeEqual(uname, UNAME);
  const validPass = safeEqual(password, PASS);

  if (!(validUser && validPass)) {
    return sendJson(res, 401, { error: "Invalid credentials" });
  }

  const token = crypto.randomBytes(32).toString("hex");
  tokens.set(token, Date.now() + TOKEN_TTL_MS);

  sendJson(res, 200, { token, expiresInSeconds: TOKEN_TTL_MS / 1000 });
});

// ---------- Protected APIs (add yours below) ----------
app.get("/status", requireAuth, (req, res) => {
  sendJson(res, 200, { status: "running", time: new Date().toISOString() });
});

app.post("/test-semulate-action", requireAuth, async (req, res) => {
  const body = req.body || {};
  const actionNumber = body.actionNumber ?? body["action number"];
  const actionName =
    body.actionName ?? body.nameOfAction ?? body["name of action"];
  if (!Number.isSafeInteger(actionNumber) || actionNumber < 1) {
    return sendJson(res, 400, { error: "actionNumber must be a positive integer" });
  }
  if (
    typeof actionName !== "string" ||
    !actionName.trim() ||
    actionName.length > 512 ||
    /[\r\n\0]/.test(actionName)
  ) {
    return sendJson(res, 400, { error: "nameOfAction must be a non-empty action name" });
  }

  try {
    const { stdout } = await execFileAsync(
      PYTHON_EXECUTABLE,
      [
        ACTION_VALIDATOR_FILE,
        "--validate-action",
        "--action-number",
        String(actionNumber),
        `--action-name=${actionName}`,
      ],
      { timeout: 5000, maxBuffer: 16 * 1024, windowsHide: true, encoding: "utf8" }
    );
    const result = JSON.parse(stdout);
    if (!result.valid) {
      return sendJson(res, 400, { ...result, providedActionName: actionName.trim() });
    }
    return sendJson(res, 200, {
      ...result,
      providedActionName: actionName.trim(),
      status: result.matches ? "matched" : "mismatch",
    });
  } catch (error) {
    console.error("Failed to validate simulated action:", error);
    return sendJson(res, 500, { error: "Failed to validate action against the action list" });
  }
});

app.post("/files-Reader", requireAuth, async (req, res) => {
  const body = req.body || {};
  const absolutePath =
    body.absolutePath ?? body["absolute path"] ?? DEFAULT_ABSOLUTE_PATH;
  const lookingFor = body.lookingFor ?? body["looking For"];
  const resultFiles = {
    BadProxy: "BadProxy.txt",
    NotOK: "NotOk.txt",
    OK: "OK.txt",
  };
  if (!Object.prototype.hasOwnProperty.call(resultFiles, lookingFor)) {
    return sendJson(res, 400, {
      error: "lookingFor must be BadProxy, NotOK, or OK",
    });
  }

  try {
    const directory = await resolveFilesDirectory(absolutePath);
    const filePath = await resolveContainedFile(
      directory,
      "Tools",
      "Result",
      resultFiles[lookingFor]
    );
    const data = await fs.readFile(filePath, "utf8");
    return sendJson(res, 200, { data });
  } catch (error) {
    const statusCode =
      error.statusCode || (error.code === "ENOENT" ? 404 : 500);
    if (statusCode === 500) {
      console.error("Failed to read requested result file:", error);
    }
    return sendJson(res, statusCode, {
      error: statusCode === 404 ? "Requested result file not found" : error.message,
    });
  }
});

app.post("/files-Writer", requireAuth, async (req, res) => {
  const body = req.body || {};
  const absolutePath =
    body.absolutePath ?? body["absolute path"] ?? DEFAULT_ABSOLUTE_PATH;
  const lookingFor = body.lookingFor ?? body["looking For"];
  const { data } = body;
  const content =
    typeof data === "string"
      ? data
      : data && typeof data === "object" && !Array.isArray(data)
        ? data.data
        : undefined;
  if (typeof lookingFor !== "string" || lookingFor.toLowerCase() !== "mails") {
    return sendJson(res, 400, { status: "not ok", error: "lookingFor must be mails" });
  }
  if (typeof content !== "string") {
    return sendJson(res, 400, {
      status: "not ok",
      error: "data must contain a string",
    });
  }

  try {
    const directory = await resolveFilesDirectory(absolutePath);
    const filePath = path.join(directory, "_MAILS");
    let existingFile;
    try {
      existingFile = await fs.lstat(filePath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (existingFile && (existingFile.isSymbolicLink() || !existingFile.isFile())) {
      return sendJson(res, 400, {
        status: "not ok",
        error: "_MAILS must be a regular file",
      });
    }

    await fs.writeFile(filePath, content, "utf8");
    return sendJson(res, 200, { status: "ok" });
  } catch (error) {
    const statusCode =
      error.statusCode || (error.code === "ENOENT" ? 404 : 500);
    if (statusCode === 500) {
      console.error("Failed to write _MAILS file:", error);
    }
    return sendJson(res, statusCode, {
      status: "not ok",
      error: statusCode === 404 ? "Directory not found" : error.message,
    });
  }
});

app.get("/newsletter-results", requireAuth, (req, res) => {
  try {
    const jobs = [...readJobHistory()].reverse();
    return sendJson(res, 200, { count: jobs.length, jobs });
  } catch (error) {
    console.error("Failed to read newsletter job log:", error);
    return sendJson(res, 500, { error: "Failed to read newsletter job log" });
  }
});

app.get("/newsletter-results/:jobId", requireAuth, (req, res) => {
  try {
    const job = readJobHistory().find((entry) => entry.jobId === req.params.jobId);
    if (!job) {
      return sendJson(res, 404, { error: "Newsletter job log entry not found" });
    }
    return sendJson(res, 200, job);
  } catch (error) {
    console.error("Failed to read newsletter job log:", error);
    return sendJson(res, 500, { error: "Failed to read newsletter job log" });
  }
});

app.get("/status-newsletters/:jobId",requireAuth ,(req, res) => {
  let job = subscriptionJobs.get(req.params.jobId);
  if (!job) {
    try {
      job = readJobHistory().find((entry) => entry.jobId === req.params.jobId);
    } catch (error) {
      console.error("Failed to read newsletter job log:", error);
      return sendJson(res, 500, { error: "Failed to read newsletter job log" });
    }
  }
  if (!job) {
    return sendJson(res, 404, { error: "Subscription job not found" });
  }

  const response = {
    jobId: job.jobId,
    status: job.status,
    cancelRequested: job.cancelRequested,
    completed: job.completed,
    total: job.total,
    emailRecords: job.emailRecords,
    results: job.results,
    persistenceError: job.persistenceError,
  };
  if (job.result) response.result = job.result;
  if (job.error) response.error = job.error;
  sendJson(res, 200, response);
});

app.post("/cancel-newsletters/:jobId", requireAuth, (req, res) => {
  const job = subscriptionJobs.get(req.params.jobId);
  if (!job) {
    return sendJson(res, 404, { error: "Subscription job not found" });
  }
  if (["completed", "failed", "cancelled", "interrupted"].includes(job.status)) {
    return sendJson(res, 409, {
      error: "Subscription job has already finished",
      jobId: job.jobId,
      status: job.status,
    });
  }

  job.cancelRequested = true;
  job.status = "cancelling";
  persistJobSafely(job);
  return sendJson(res, 202, {
    jobId: job.jobId,
    status: job.status,
    message: "Cancellation requested; currently running tasks will finish first",
    persistenceError: job.persistenceError,
  });
});

app.post("/sub-newsletters", requireAuth, async (req, res) => {
  console.log("POST /sub-newsletters request:", req.body);

  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return sendJson(res, 400, {
      error: "Expected an object with workertag, emails, newslettersPerEmail, concurrency, and optional emailsPerNewsletterGroup",
    });
  }

  const {
    workertag,
    emails: emailRecords,
    newslettersPerEmail,
    emailsPerNewsletterGroup,
    concurrency,
  } = req.body;
  if (typeof workertag !== "string" || !workertag.trim()) {
    return sendJson(res, 400, { error: "workertag is required" });
  }
  if (workertag.trim() !== WORKERTAG) {
    return sendJson(res, 403, {
      error: `Worker tag mismatch. This server is configured for "${WORKERTAG}".`,
    });
  }
  if (!Array.isArray(emailRecords)) {
    return sendJson(res, 400, { error: "emails must be an array of email records" });
  }
  if (!Number.isInteger(newslettersPerEmail) || newslettersPerEmail < 1 || newslettersPerEmail > NEWSLETTERS.length) {
    return sendJson(res, 400, {
      error: `newslettersPerEmail must be an integer between 1 and ${NEWSLETTERS.length}`,
    });
  }
  if (
    emailsPerNewsletterGroup !== undefined &&
    (!Number.isSafeInteger(emailsPerNewsletterGroup) || emailsPerNewsletterGroup < 1)
  ) {
    return sendJson(res, 400, {
      error: "emailsPerNewsletterGroup must be a positive safe integer",
    });
  }
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    return sendJson(res, 400, { error: "concurrency must be a positive integer" });
  }

  const emails = [];
  for (const [index, record] of emailRecords.entries()) {
    if (!record || typeof record !== "object" || Array.isArray(record) || typeof record.email !== "string") {
      return sendJson(res, 400, { error: `Record at index ${index} must include an email string` });
    }

    const email = record.email.trim();
    if (!email || /[\r\n]/.test(email)) {
      return sendJson(res, 400, { error: `Record at index ${index} must include a single-line email` });
    }
    emails.push(email);
  }

  if (activeSubscriptionJobId) {
    return sendJson(res, 409, {
      error: "A subscription job is already running",
      jobId: activeSubscriptionJobId,
    });
  }

  const jobId = crypto.randomBytes(16).toString("hex");
  const job = {
    jobId,
    status: "queued",
    cancelRequested: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    persistenceError: null,
    completed: 0,
    total: 0,
    emailRecords: Array.from(
      new Map(emails.map((email) => [email.toLowerCase(), email])).values(),
      (email) => ({
        email,
        status: "pending",
        completed: 0,
        total: 0,
        successCount: 0,
        failedCount: 0,
        cancelledCount: 0,
      })
    ),
    results: [],
    result: null,
    error: null,
  };
  subscriptionJobs.set(jobId, job);
  activeSubscriptionJobId = jobId;

  try {
    persistJob(job);
  } catch (error) {
    subscriptionJobs.delete(jobId);
    activeSubscriptionJobId = null;
    console.error("Failed to create newsletter job log entry:", error);
    return sendJson(res, 500, { error: "Failed to create newsletter job log entry" });
  }

  try {
    await fs.writeFile(EMAILS_FILE, emails.length ? `${emails.join("\n")}\n` : "", "utf8");
  } catch (error) {
    job.status = "failed";
    job.error = error.message || String(error);
    persistJobSafely(job);
    activeSubscriptionJobId = null;
    console.error("Failed to save /sub-newsletters email records:", error);
    return sendJson(res, 500, { error: "Failed to save email records" });
  }

  const response = {
    jobId,
    status: job.status,
    statusUrl: `/status-newsletters/${jobId}`,
  };
  sendJson(res, 202, response);

  job.status = job.cancelRequested ? "cancelling" : "running";
  startSubNewsLetterSubscription(EMAILS_FILE, newslettersPerEmail, concurrency, {
    emailsPerNewsletterGroup,
    onProgress: (progress) => {
      if (typeof progress.completed === "number") job.completed = progress.completed;
      if (typeof progress.total === "number") job.total = progress.total;

      if (progress.type === "initialized") {
        job.emailRecords = progress.records.map(({ email, total }) => ({
          email,
          status: "pending",
          completed: 0,
          total,
          successCount: 0,
          failedCount: 0,
          cancelledCount: 0,
        }));
      } else if (progress.type === "started") {
        const record = job.emailRecords.find(
          (item) => item.email.toLowerCase() === progress.email.toLowerCase()
        );
        if (record) record.status = "in_progress";
      } else if (progress.type === "completed" && progress.result) {
        const { result } = progress;
        job.results.push(result);
        const record = job.emailRecords.find(
          (item) => item.email.toLowerCase() === result.email.toLowerCase()
        );
        if (record) {
          record.completed++;
          if (result.status === "success") {
            record.successCount++;
          } else if (result.status === "cancelled") {
            record.cancelledCount++;
          } else {
            record.failedCount++;
          }
          record.status = record.completed < record.total
            ? "in_progress"
            : record.cancelledCount > 0
              ? "cancelled"
              : record.failedCount > 0
              ? "failed"
              : "success";
        }
      }
      persistJobSafely(job);
    },
    shouldCancel: () => job.cancelRequested,
  })
    .then((result) => {
      job.result = result;
      job.status = result.cancelled.length > 0 ? "cancelled" : "completed";
      persistJobSafely(job);
      console.log(
        `Subscription job ${jobId} ${job.status}. success: ${result.success.length}, failed: ${result.failed.length}, cancelled: ${result.cancelled.length}`
      );
    })
    .catch((error) => {
      job.status = "failed";
      job.error = error.message || String(error);
      persistJobSafely(job);
      console.error(`Subscription job ${jobId} failed:`, error);
    })
    .finally(() => {
      activeSubscriptionJobId = null;
    });
});

// Example of another protected API
app.post("/run", requireAuth, (req, res) => {
  const { task } = req.body || {};
  sendJson(res, 200, { message: `Task received: ${task || "none"}` });
});

app.use(requireAuth, actionRunnerRouter);

app.listen(PORT, () => {
  console.log(`emailManagerRemoteRunnerService running on port ${PORT}`);
});
