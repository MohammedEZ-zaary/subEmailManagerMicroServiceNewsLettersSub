const fs = require("fs");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const ABSOLUTE_PATH = path.resolve(process.env.ABSOLUTE_PATH || __dirname);

function sortBySpam(inputFile = "INBOX_SPAM_COUNT.txt", outputFile = "INBOX_SPAM_COUNT_OUTPUT.txt") {
  const entries = [];
  const absoluteInputFile = path.resolve(ABSOLUTE_PATH, inputFile);
  const absoluteOutputFile = path.resolve(ABSOLUTE_PATH, outputFile);

  const spamPattern = /\bSpam\s*[:=]?\s*([\d,]+)/i;
  const inboxPattern = /\bInbox\s*[:=]?\s*([\d,]+)/i;
  const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

  const content = fs.readFileSync(absoluteInputFile, "utf-8");
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    if (!rawLine.trim()) {
      continue; // Skip empty lines
    }

    const match = spamPattern.exec(rawLine);
    if (match) {
      const spam = Number.parseInt(match[1].replace(/,/g, ""), 10);
      const inboxMatch = inboxPattern.exec(rawLine);
      const emailMatch = emailPattern.exec(rawLine);

      entries.push({
        spam,
        inbox: inboxMatch
          ? Number.parseInt(inboxMatch[1].replace(/,/g, ""), 10)
          : null,
        email: emailMatch ? emailMatch[0] : null,
      });
    }
  }

  entries.sort((a, b) => b.spam - a.spam);

  fs.writeFileSync(absoluteOutputFile, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
  return entries;
}

module.exports = sortBySpam;

if (require.main === module) {
  console.log(JSON.stringify(sortBySpam(), null, 2));
}