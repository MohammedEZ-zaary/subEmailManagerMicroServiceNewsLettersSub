const express = require("express");
const crypto = require("node:crypto");
const { spawn, execFile } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const router = express.Router();
const scriptDir = path.join(__dirname, "testSemulate");
const scriptPath = path.join(scriptDir, "SETUP_N8.pyc");
const logsDir = path.join(__dirname, "logs");
const pythonExecutable =
  process.env.PYTHON_EXECUTABLE || (process.platform === "win32" ? "python" : "python3");
const absolutePath = path.resolve(process.env.ABSOLUTE_PATH || __dirname);

const PROMPT_TIMEOUT_MS = 25_000;
const CHROME_POLL_INTERVAL_MS = 2_000;
const isWindows = process.platform === "win32";
const ACTIVE_STATUSES = new Set([
  "waiting_for_prompts",
  "running",
  "waiting_for_chrome_close",
  "paused",
  "cancelling",
]);

fs.mkdirSync(logsDir, { recursive: true });

const jobs = new Map();

function sortSpamCounts(
  inputFile = "INBOX_SPAM_COUNT.txt",
  outputFile = "INBOX_SPAM_COUNT_OUTPUT.txt"
) {
  const absoluteInputFile = path.resolve(absolutePath, inputFile);
  const absoluteOutputFile = path.resolve(absolutePath, outputFile);
  const spamPattern = /\bSpam\s*[:=]?\s*([\d,]+)/i;
  const inboxPattern = /\bInbox\s*[:=]?\s*([\d,]+)/i;
  const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
  const lines = fs.readFileSync(absoluteInputFile, "utf-8").split(/\r?\n/);
  const entries = [];

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;

    const spamMatch = spamPattern.exec(rawLine);
    if (!spamMatch) continue;

    const inboxMatch = inboxPattern.exec(rawLine);
    const emailMatch = emailPattern.exec(rawLine);
    entries.push({
      spam: Number.parseInt(spamMatch[1].replace(/,/g, ""), 10),
      inbox: inboxMatch
        ? Number.parseInt(inboxMatch[1].replace(/,/g, ""), 10)
        : null,
      email: emailMatch ? emailMatch[0] : null,
    });
  }

  entries.sort((a, b) => b.spam - a.spam);
  fs.writeFileSync(absoluteOutputFile, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
  return entries;
}

function logPy(jobId, tag, text) {
  const ts = new Date().toISOString().split("T")[1].slice(0, -1);
  process.stdout.write(`[${ts}] [${jobId}] [${tag}] ${text}`);
}

function stripAnsi(text) {
  return text.replace(/\x1B\[[0-9;]*[A-Za-z]/g, "");
}

function findActiveSetupJob() {
  for (const job of jobs.values()) {
    if (ACTIVE_STATUSES.has(job.status)) {
      return job;
    }
  }
  return null;
}

function checkChromeProcesses() {
  return new Promise((resolve) => {
    if (isWindows) {
      execFile("tasklist", ["/FI", "IMAGENAME eq chrome.exe", "/FO", "CSV", "/NH"], (err, stdout) => {
        if (!err && /"chrome\.exe"/i.test(stdout || "")) {
          return resolve({ running: true, error: null });
        }
        execFile(
          "powershell",
          [
            "-NoProfile",
            "-Command",
            "if (Get-Process chrome -ErrorAction SilentlyContinue) { 'YES' }",
          ],
          (psErr, psOut) => {
            if (psErr) return resolve({ running: false, error: psErr.message });
            resolve({ running: /YES/i.test(psOut || ""), error: null });
          }
        );
      });
      return;
    }

    const cmd = process.platform === "darwin" ? "Google Chrome" : "chrome";
    execFile("pgrep", ["-f", cmd], (err, stdout) => {
      if (err) return resolve({ running: false, error: null });
      resolve({ running: Boolean((stdout || "").trim()), error: null });
    });
  });
}

function waitUntilChromeClosed(job, intervalMs = CHROME_POLL_INTERVAL_MS) {
  if (job.chromeWaitPromise) return job.chromeWaitPromise;

  job.chromeWaitPromise = new Promise((resolve) => {
    let lastLogTime = 0;

    async function poll() {
      if (job.cancelRequested) {
        return resolve(true);
      }

      const { running } = await checkChromeProcesses();
      job.chromeRunning = running;

      if (!running) {
        return resolve(false);
      }

      const now = Date.now();
      if (now - lastLogTime >= 10_000) {
        lastLogTime = now;
        logPy(job.id, "WAIT", "chrome.exe still open; waiting until closed...\n");
      }

      setTimeout(poll, intervalMs);
    }

    poll();
  });

  return job.chromeWaitPromise;
}

function killProcessTree(job) {
  if (!job) return;
  try {
    if (isWindows && job.pid) {
      spawn("taskkill", ["/PID", String(job.pid), "/T", "/F"], { stdio: "ignore" });
    } else if (job.child) {
      if (job.pid) {
        try {
          process.kill(job.pid, "SIGCONT");
        } catch (_) {}
      }
      job.child.kill("SIGTERM");
      setTimeout(() => {
        if (job.child && !job.child.killed) {
          job.child.kill("SIGKILL");
        }
      }, 3_000);
    }
  } catch (_) {}
}

function resolveActionFromMenu(stdoutText, fallbackAction, actionName) {
  const clean = stripAnsi(stdoutText);
  const target = String(actionName || "").trim().toLowerCase();
  const entries = [];
  const seenNums = new Set();

  // 1) Primary format: [27]  [ CHANGE Language ]
  const bracketRegex = /\[\s*(\d+)\s*\]\s*\[\s*([^\]]+?)\s*\]/g;
  for (const m of clean.matchAll(bracketRegex)) {
    const num = m[1];
    const label = m[2].trim();
    entries.push({ num, label, lower: label.toLowerCase() });
    seenNums.add(num);
  }

  // 2) Fallback for lines like: [27] CHANGE Language  or  27 - CHANGE Language  or  27. CHANGE Language
  for (const rawLine of clean.split(/\r?\n/)) {
    const m = rawLine.match(/^\s*(?:\[\s*(\d+)\s*\]|(\d+)\s*[-.):\]])\s*(.+?)\s*$/);
    if (!m) continue;
    const num = m[1] || m[2];
    if (seenNums.has(num)) continue;
    const label = m[3].replace(/^\[|\]$/g, "").trim();
    if (!label) continue;
    entries.push({ num, label, lower: label.toLowerCase() });
    seenNums.add(num);
  }

  if (!target) {
    return {
      actionToSend: String(fallbackAction),
      resolvedFromName: false,
      matchedLabel: null,
      foundInMenu: null,
      changedFromRequest: false,
      entries,
    };
  }

  const exact = entries.find((e) => e.lower === target);
  const partial = exact || entries.find((e) => e.lower.includes(target));

  if (partial) {
    return {
      actionToSend: partial.num,
      resolvedFromName: true,
      matchedLabel: partial.label,
      foundInMenu: true,
      changedFromRequest: String(fallbackAction) !== partial.num,
      entries,
    };
  }

  return {
    actionToSend: String(fallbackAction),
    resolvedFromName: false,
    matchedLabel: null,
    foundInMenu: false,
    changedFromRequest: false,
    entries,
  };
}
function openVisibleTerminal(action, loops) {
  const safeAction = Number(action);
  const safeLoops = Number(loops);

  if (isWindows) {
    const runnerPath = path.join(scriptDir, "_run_setup_n8.py");
    const runnerCode = [
      "import io, runpy, sys",
      `sys.stdin = io.StringIO(${JSON.stringify(`${safeAction}\n${safeLoops}\n`)})`,
      `runpy.run_path(${JSON.stringify(scriptPath)}, run_name="__main__")`,
    ].join("\n");

    fs.writeFileSync(runnerPath, runnerCode, "utf8");

    const child = spawn(
      `start "SETUP_N8" cmd /k ""${pythonExecutable}" -u "${runnerPath}""`,
      {
        cwd: scriptDir,
        detached: true,
        stdio: "ignore",
        shell: true,
      }
    );
    child.unref();
    return;
  }

  if (process.platform === "darwin") {
    const cmd = `cd '${scriptDir}' && printf '%s\\n%s\\n' '${safeAction}' '${safeLoops}' | '${pythonExecutable}' -u '${scriptPath}'; exec $SHELL`;
    const child = spawn(
      "osascript",
      ["-e", `tell application "Terminal" to do script "${cmd.replace(/"/g, '\\"')}"`],
      { detached: true, stdio: "ignore" }
    );
    child.unref();
    return;
  }

  const shellCmd = `cd '${scriptDir}' && printf '%s\\n%s\\n' '${safeAction}' '${safeLoops}' | '${pythonExecutable}' -u '${scriptPath}'; exec bash`;
  const child = spawn("gnome-terminal", ["--", "bash", "-lc", shellCmd], {
    detached: true,
    stdio: "ignore",
  });
  child.on("error", () => {
    const fallback = spawn("xterm", ["-hold", "-e", shellCmd], {
      detached: true,
      stdio: "ignore",
    });
    fallback.unref();
  });
  child.unref();
}

function getJobSummary(job) {
  return {
    id: job.id,
    status: job.status,
    pid: job.pid,
    action: job.action,
    resolvedAction: job.resolvedAction,
    actionName: job.actionName,
    loops: job.loops,
    startedAt: job.startedAt,
    pausedAt: job.pausedAt,
    endedAt: job.endedAt,
    exitCode: job.exitCode,
    chromeRunning: job.chromeRunning,
    chromeRunningOnFinish: job.chromeRunningOnFinish,
    error: job.error,
    logFile: job.logFile,
  };
}

router.post("/api/sort-spam", (req, res) => {
  try {
    return res.json(sortSpamCounts());
  } catch (error) {
    console.error("Failed to sort spam counts:", error);
    return res.status(500).json({ error: "Failed to sort spam counts." });
  }
});

router.post("/api/run-setup", (req, res) => {
  const {
    action,
    actionName = "",
    requireNameMatch = true,
    loops,
    openTerminal,
    closeStdinAfterLoops = true,
  } = req.body || {};

  if (action === undefined || !/^\d+$/.test(String(action))) {
    return res.status(400).json({ ok: false, error: "Invalid numeric 'action'." });
  }
  if (loops === undefined || !/^\d+$/.test(String(loops))) {
    return res.status(400).json({ ok: false, error: "Invalid numeric 'loops'." });
  }

  if (!fs.existsSync(scriptPath)) {
    return res.status(404).json({ ok: false, error: "SETUP_N8.pyc not found" });
  }

  // Prevent starting two SETUP_N8.pyc jobs at the same time
  const activeJob = findActiveSetupJob();
  if (activeJob) {
    return res.status(409).json({
      ok: false,
      error: `SETUP_N8.pyc is already running (jobId: ${activeJob.id}, status: ${activeJob.status}).`,
      activeJobId: activeJob.id,
      activeStatus: activeJob.status,
    });
  }

  if (openTerminal === true) {
    openVisibleTerminal(action, loops);
    return res.json({
      ok: true,
      launched_terminal: true,
      message: "Opened terminal window to run SETUP_N8.pyc",
    });
  }

  const jobId = crypto.randomUUID();
  const logFile = path.join(logsDir, `${jobId}.log`);
  const logStream = fs.createWriteStream(logFile, { flags: "a" });

  const job = {
    id: jobId,
    action: Number(action),
    resolvedAction: null,
    actionName: String(actionName || "").trim(),
    loops: Number(loops),
    status: "waiting_for_prompts",
    startedAt: new Date().toISOString(),
    pausedAt: null,
    endedAt: null,
    exitCode: null,
    chromeRunning: null,
    chromeRunningOnFinish: null,
    chromeWaitPromise: null,
    logFile,
    pid: null,
    error: null,
    cancelRequested: false,
    finishedByPrompt: false,
    child: null,
  };
  jobs.set(jobId, job);

  const startedMs = Date.now();
  let stdoutBuffer = "";
  let sentAction = false;
  let sentLoops = false;
  let responded = false;
  let promptTimer = null;
  let finalized = false;
  let finalizePromise = null;

  const clearPromptTimer = () => {
    if (promptTimer) {
      clearTimeout(promptTimer);
      promptTimer = null;
    }
  };

  const finishResponse = (statusCode, payload) => {
    if (!responded) {
      responded = true;
      res.status(statusCode).json(payload);
    }
  };

  const finalizeJob = (
    nextStatus,
    exitCode = null,
    signal = null,
    errMessage = null,
    options = {}
  ) => {
    const { waitForChrome = false } = options;
    if (finalizePromise) return finalizePromise;
    finalized = true;

    finalizePromise = (async () => {
      clearPromptTimer();
      job.child = null;
      if (exitCode !== null && exitCode !== undefined) job.exitCode = exitCode;
      if (errMessage) job.error = errMessage;

      let finalStatus = nextStatus;

      if (waitForChrome && !job.cancelRequested) {
        const chromeCheck = await checkChromeProcesses();
        job.chromeRunning = chromeCheck.running;

        if (chromeCheck.running) {
          job.status = "waiting_for_chrome_close";
          logPy(jobId, "WAIT", "Finish prompt seen; waiting until Chrome closes...\n");
          await waitUntilChromeClosed(job, CHROME_POLL_INTERVAL_MS);
        }
      }

      if (job.cancelRequested) {
        finalStatus = "cancelled";
      }

      job.chromeRunningOnFinish = Boolean(job.chromeRunning);
      job.endedAt = new Date().toISOString();
      job.status = finalStatus;

      logPy(
        jobId,
        "EXIT",
        `code=${job.exitCode} signal=${signal || "none"} status=${job.status} chromeRunning=${job.chromeRunningOnFinish}\n`
      );

      if (!logStream.closed && !logStream.destroyed) {
        logStream.end();
      }
    })();

    return finalizePromise;
  };

  const child = spawn(pythonExecutable, ["-u", scriptPath], {
    cwd: scriptDir,
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
  });
  job.child = child;
  job.pid = child.pid;

  child.stdout.on("data", (chunk) => {
    const text = chunk.toString();
    stdoutBuffer += text;
    if (!finalized && !logStream.closed && !logStream.destroyed) {
      logStream.write(text);
    }
    logPy(jobId, "PY", text);

    if (!sentAction && stdoutBuffer.includes("Choose An Action Number")) {
      const check = resolveActionFromMenu(stdoutBuffer, action, actionName);
      const hasActionName = String(actionName || "").trim().length > 0;

      if (hasActionName && requireNameMatch) {
        if (!check.foundInMenu) {
          sentAction = true;
          const errMsg = `Action name "${actionName}" not found in menu.`;
          logPy(jobId, "ERR", `${errMsg}\n`);
          killProcessTree(job);
          finalizeJob("failed", null, null, errMsg).finally(() => {
            finishResponse(409, {
              ok: false,
              jobId,
              error: errMsg,
              requestedAction: Number(action),
              actionName: job.actionName,
              logFile,
            });
          });
          return;
        }

        if (check.changedFromRequest) {
          sentAction = true;
          const errMsg = `Action number mismatch: requested ${action} for "${actionName}", but menu shows [${check.actionToSend}] [${check.matchedLabel}].`;
          logPy(jobId, "ERR", `${errMsg}\n`);
          killProcessTree(job);
          finalizeJob("failed", null, null, errMsg).finally(() => {
            finishResponse(409, {
              ok: false,
              jobId,
              error: errMsg,
              requestedAction: Number(action),
              actualAction: Number(check.actionToSend),
              matchedLabel: check.matchedLabel,
              actionName: job.actionName,
              logFile,
            });
          });
          return;
        }
      }

      sentAction = true;
      job.resolvedAction = Number(check.actionToSend);

      logPy(
        jobId,
        "IN",
        `action=${check.actionToSend}${check.matchedLabel ? ` (${check.matchedLabel})` : ""} (+${Date.now() - startedMs}ms)\n`
      );
      child.stdin.write(`${check.actionToSend}\n`);

      promptTimer = setTimeout(() => {
        if (!sentLoops) {
          const errMsg = "Prompts did not complete within 25s";
          killProcessTree(job);
          finalizeJob("prompt_timeout", null, "SIGKILL", errMsg).finally(() => {
            finishResponse(504, {
              ok: false,
              jobId,
              error: errMsg,
              sentAction,
              sentLoops,
              logFile,
            });
          });
        }
      }, PROMPT_TIMEOUT_MS);
    }

    if (sentAction && !sentLoops && stdoutBuffer.includes("Please ENTER Number of Loops")) {
      sentLoops = true;
      clearPromptTimer();
      logPy(jobId, "IN", `loops=${loops} (+${Date.now() - startedMs}ms)\n`);
      child.stdin.write(`${loops}\n`);
      if (closeStdinAfterLoops) {
        child.stdin.end();
      }

      if (!job.cancelRequested && !finalized) {
        job.status = "running";
      }
      finishResponse(202, {
        ok: true,
        jobId,
        status: job.status,
        resolvedAction: job.resolvedAction,
        logFile,
        message: "Both inputs sent; job is now running in the background.",
      });
    }

    // Prompt seen: kill Python wrapper if stuck on input(), then wait until Chrome closes
    if (!job.finishedByPrompt && !finalized && /press any key to continue/i.test(stripAnsi(stdoutBuffer))) {
      job.finishedByPrompt = true;
      killProcessTree(job);
      finalizeJob("finished", null, null, null, { waitForChrome: true });
    }
  });

  child.stderr.on("data", (chunk) => {
    const text = chunk.toString();
    if (!finalized && !logStream.closed && !logStream.destroyed) {
      logStream.write(`[STDERR] ${text}`);
    }
    logPy(jobId, "PY ERR", text);
  });

  child.on("error", (err) => {
    finalizeJob("failed", null, null, err.message).finally(() => {
      finishResponse(500, { ok: false, jobId, error: err.message });
    });
  });

  child.on("close", (code, signal) => {
    let nextStatus;
    let waitForChrome = false;

    if (job.finishedByPrompt) {
      nextStatus = "finished";
      waitForChrome = true;
    } else if (job.cancelRequested || signal === "SIGTERM" || signal === "SIGKILL") {
      nextStatus =
        job.status === "failed" || job.status === "prompt_timeout" ? job.status : "cancelled";
    } else if (job.status === "failed" || job.status === "prompt_timeout") {
      nextStatus = job.status;
    } else {
      nextStatus = code === 0 ? "finished" : "failed";
      waitForChrome = code === 0;
    }

    finalizeJob(nextStatus, code, signal, null, { waitForChrome }).finally(() => {
      finishResponse(code === 0 ? 200 : 500, {
        ok: code === 0,
        jobId,
        exit_code: code,
        status: job.status,
        chromeRunning: job.chromeRunningOnFinish,
        logFile,
      });
    });
  });
});

// Status + recent logs + live Chrome check
router.get("/api/run-setup/:jobId", async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ ok: false, error: "Job not found" });
  }

  const tailLines = Math.min(Math.max(Number(req.query.tail || 100), 1), 1000);
  let tail = "";
  if (fs.existsSync(job.logFile)) {
    const lines = fs.readFileSync(job.logFile, "utf8").split(/\r?\n/);
    tail = lines.slice(-tailLines).join("\n");
  }

  const chromeCheck = await checkChromeProcesses();
  job.chromeRunning = chromeCheck.running;

  return res.json({
    ok: true,
    job: getJobSummary(job),
    chromeRunning: chromeCheck.running,
    tail,
  });
});

// Pause job (POSIX: SIGSTOP)
router.post("/api/run-setup/:jobId/pause", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ ok: false, error: "Job not found" });
  }
  if (isWindows) {
    return res.status(501).json({
      ok: false,
      error: "Pause/resume via SIGSTOP/SIGCONT is not supported on Windows.",
    });
  }
  if (!job.pid || !["running", "waiting_for_prompts"].includes(job.status)) {
    return res.status(409).json({
      ok: false,
      error: `Cannot pause job in status '${job.status}'.`,
    });
  }

  try {
    process.kill(job.pid, "SIGSTOP");
    job.status = "paused";
    job.pausedAt = new Date().toISOString();
    logPy(job.id, "CTRL", "paused (SIGSTOP)\n");
    return res.json({ ok: true, job: getJobSummary(job) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Resume paused job (POSIX: SIGCONT)
router.post("/api/run-setup/:jobId/resume", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ ok: false, error: "Job not found" });
  }
  if (isWindows) {
    return res.status(501).json({
      ok: false,
      error: "Pause/resume via SIGSTOP/SIGCONT is not supported on Windows.",
    });
  }
  if (job.status !== "paused" || !job.pid) {
    return res.status(409).json({
      ok: false,
      error: `Cannot resume job in status '${job.status}'.`,
    });
  }

  try {
    process.kill(job.pid, "SIGCONT");
    job.status = "running";
    job.pausedAt = null;
    logPy(job.id, "CTRL", "resumed (SIGCONT)\n");
    return res.json({ ok: true, job: getJobSummary(job) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Cancel job (also stops waiting for Chrome)
router.post("/api/run-setup/:jobId/cancel", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ ok: false, error: "Job not found" });
  }
  if (["finished", "completed", "failed", "cancelled", "prompt_timeout"].includes(job.status)) {
    return res.status(409).json({
      ok: false,
      error: `Job is already '${job.status}'.`,
      job: getJobSummary(job),
    });
  }

  job.cancelRequested = true;
  job.status = "cancelling";

  try {
    killProcessTree(job);
    logPy(job.id, "CTRL", "cancel requested\n");
    return res.json({ ok: true, job: getJobSummary(job) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;