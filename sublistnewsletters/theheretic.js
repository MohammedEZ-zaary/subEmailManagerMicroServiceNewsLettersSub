const https = require("https");

function subscribe(email) {
  const url = "https://www.theheretic.xyz/subscribe?email=";

  const payload = JSON.stringify({
    sessionStarted: Date.now(),
    landingReferrer: "",
    landingUrl: url,
    landingSurface: "publisher",
    landingPublicationId: 1194460,
    referrer: "",
    first_url: url,
    first_referrer: "",
    current_url: url,
    current_referrer: "",
    first_session_url: url,
    first_session_referrer: "",
    referral_code: "",
    source: "subscribe_page",
    referring_pub_id: "",
    additional_referring_pub_ids: "",
    email,
  });

  const options = {
    hostname: "www.theheretic.xyz",
    path: "/api/v1/free",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(payload),
      "Accept": "*/*",
      "Accept-Encoding": "gzip, deflate, br",
      "Origin": "https://www.theheretic.xyz",
      "Referer": url,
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
          console.log(data.slice(0, 500));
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

function extractTheHereticMessage(rawResult, fallback) {
  if (rawResult && typeof rawResult === "object") {
    if (typeof rawResult.message === "string" && rawResult.message.trim()) {
      return rawResult.message.trim();
    }
    if (typeof rawResult.error === "string" && rawResult.error.trim()) {
      return rawResult.error.trim();
    }
    if (Array.isArray(rawResult.errors) && rawResult.errors.length) {
      return rawResult.errors
        .map((e) => (typeof e === "string" ? e : e && e.message))
        .filter(Boolean)
        .join("; ");
    }
    if (typeof rawResult.status === "string" && rawResult.status.trim()) {
      return rawResult.status.trim();
    }
    return JSON.stringify(rawResult);
  }

  if (typeof rawResult === "string" && rawResult.trim()) {
    return rawResult.trim();
  }

  return fallback;
}

async function runTheHereticSubscription(email, options = {}) {
  const { nameofnewsletter = "The Heretic" } = options;

  try {
    const rawResult = await subscribe(email);
    const isObject = rawResult && typeof rawResult === "object";
    const hasExplicitError =
      isObject &&
      (Boolean(rawResult.error) ||
        (Array.isArray(rawResult.errors) && rawResult.errors.length > 0) ||
        rawResult.success === false ||
        (typeof rawResult.status === "string" &&
          /error|fail|invalid/i.test(rawResult.status)));

    if (!hasExplicitError && rawResult !== undefined) {
      return buildStandardResponse({
        email,
        status: "success",
        message: extractTheHereticMessage(
          rawResult,
          "Subscribed successfully."
        ),
        nameofnewsletter,
      });
    }

    return buildStandardResponse({
      email,
      status: "error",
      message: extractTheHereticMessage(rawResult, "Subscription failed."),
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

module.exports = subscribe;
module.exports.subscribe = subscribe;
module.exports.buildStandardResponse = buildStandardResponse;
module.exports.runTheHereticSubscription = runTheHereticSubscription;