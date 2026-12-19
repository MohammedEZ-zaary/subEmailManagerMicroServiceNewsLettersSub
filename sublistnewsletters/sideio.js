const fs = require("fs");
const https = require("https");

// Reads cookies.txt and returns a "name=value; name2=value2" string.
// Supports both a raw cookie string and the Netscape cookies.txt format.
function loadCookies(path = ".", host = "sidebar.io") {
  const content = fs.readFileSync(path, "utf8").trim();
  const lines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  // Single line with "name=value;" pairs -> already a raw Cookie header
  if (lines.length === 1 && lines[0].includes("=") && !lines[0].includes("\t")) {
    return lines[0];
  }

  // Netscape format: domain, flag, path, secure, expiry, name, value
  const cookies = new Map();
  for (let line of lines) {
    if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
    else if (line.startsWith("#")) continue;

    let p = line.split("\t");
    if (p.length < 7) p = line.split(/\s+/);
    if (p.length < 7) continue;

    const domain = p[0].replace(/^\./, "");
    if (host !== domain && !host.endsWith("." + domain)) continue;

    cookies.set(p[5], p.slice(6).join(" ")); // Map removes duplicate names
  }

  const header = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  console.log(`Cookie header: ${cookies.size} cookies, ${header.length} bytes`);
  return header;
}

function addEmailNewsletter(email) {
  const payload = JSON.stringify({
    operationName: "addEmailNewsletter",
    variables: { email },
    query: `mutation addEmailNewsletter($email: String) {
  addEmailNewsletter(email: $email) {
    ...NewsletterResponseFragment
    __typename
  }
}

fragment NewsletterResponseFragment on NewsletterResponse {
  email
  success
  error
  __typename
}
`,
  });

  const options = {
    hostname: "sidebar.io",
    path: "/graphql",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(payload),
      "Accept": "*/*",
      "Origin": "https://sidebar.io",
      "Referer": "https://sidebar.io/",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", chunk => (data += chunk));
      res.on("end", () => {
        console.log("Status:", res.statusCode);
        try {
          const json = JSON.parse(data);
          console.log(JSON.stringify(json, null, 2));
          resolve(json);
        } catch {
          console.log(data);
          resolve(data);
        }
      });
    });

    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function buildStandardResponse({ email, status, message, nameofnewsletter }) {
  return {
    email: String(email || ""),
    status: status === "success" ? "success" : "error",
    message: String(message || ""),
    nameofnewsletter: String(nameofnewsletter || ""),
  };
}

async function runSidebarSubscription(email, options = {}) {
  const { nameofnewsletter = "Sidebar" } = options;

  try {
    const rawResult = await addEmailNewsletter(email);
    const gqlResponse =
      rawResult && typeof rawResult === "object" && rawResult.data
        ? rawResult.data.addEmailNewsletter
        : null;

    if (gqlResponse && typeof gqlResponse === "object") {
      const isSuccess = Boolean(gqlResponse.success) && !gqlResponse.error;

      if (isSuccess) {
        const successObj =
          typeof gqlResponse.success === "object" ? gqlResponse.success : {};
        const detail = [successObj.result, successObj.status]
          .filter(Boolean)
          .join(" - ");

        return buildStandardResponse({
          email: gqlResponse.email || email,
          status: "success",
          message: detail || "Subscribed successfully.",
          nameofnewsletter,
        });
      }

      return buildStandardResponse({
        email: gqlResponse.email || email,
        status: "error",
        message: gqlResponse.error || "Subscription failed.",
        nameofnewsletter,
      });
    }

    if (rawResult && typeof rawResult === "object" && Array.isArray(rawResult.errors)) {
      const gqlErrorMsg = rawResult.errors.map((e) => e.message).filter(Boolean).join("; ");
      return buildStandardResponse({
        email,
        status: "error",
        message: gqlErrorMsg || "GraphQL error.",
        nameofnewsletter,
      });
    }

    return buildStandardResponse({
      email,
      status: "error",
      message:
        typeof rawResult === "string" && rawResult.trim()
          ? rawResult.trim()
          : "Unexpected response from Sidebar.",
      nameofnewsletter,
    });
  } catch (err) {
    return buildStandardResponse({
      email,
      status: "error",
      message: err && err.message ? err.message : String(err),
      nameofnewsletter,
    });
  }
}

module.exports = addEmailNewsletter;
module.exports.addEmailNewsletter = addEmailNewsletter;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runSidebarSubscription = runSidebarSubscription;