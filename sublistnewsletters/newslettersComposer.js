// const { runAlJazeeraSubscription ,} = require("./aljazeera");
// const {runAxiosSubscription} = require("./axios");
// const {runCatSubscription} = require("./cat");
// const {runConvertKitSubscription} = require("./chrisguillebeau");
// const {runBrainFoodSubscription} = require("./fs.blog");
// const {runIsealSubscription} = require("./isealalliance");
// const {runRedefSubscription} = require("./redef");
// const {runSidebarSubscription} = require("./sideio");
// const {runTheHereticSubscription} = require("./theheretic");
// const { runBeehiivSubscription } = require("./wright-on-leadership");
// const { runWsjSubscription } = require("./wsj");


// (async () => {
//   const res = await runAlJazeeraSubscription("userq@gmail.com", 1, {
//     selectAll: true,
//     nameofnewsletter: "All Al Jazeera Newsletters",
//   });
//   console.log(res);
// })();
/*
[Running] node "c:\Users\ZAARY\Documents\sublistnewsletters\newslettersComposer.js"
[Slot 1] Reusing existing profile cookies for userq@.com
[Slot 1] (userq@.com) Clicked "Select All".
[Slot 1] Clicked #subscribe-newsletter for userq@.com.
[Slot 1] (userq@.com) Page error: Please enter a valid email address.
{
  email: 'userq@.com',
  status: 'error',
  message: 'Please enter a valid email address.',
  nameofnewsletter: 'All Al Jazeera Newsletters'
}


[Slot 1] Reusing existing profile cookies for userq@gmail.com
[Slot 1] (userq@gmail.com) Clicked "Select All".
[Slot 1] Clicked #subscribe-newsletter for userq@gmail.com.
[Slot 1] (userq@gmail.com) Confirmed: Please check your email to confirm your subscription
{
  email: 'userq@gmail.com',
  status: 'success',
  message: 'Please check your email to confirm your subscription',
  nameofnewsletter: 'All Al Jazeera Newsletters'
}

*/


// runAxiosSubscription("mohamedzaariy2l.com", 12).then((result) => {
//   console.log(result);
// });


/*
[Running] node "c:\Users\ZAARY\Documents\sublistnewsletters\newslettersComposer.js"
[Slot 12] Loaded 10 cookies for mohamedzaariy2@il.com
[Slot 12] Clicked Sign up for mohamedzaariy2@il.com. If a captcha appears, solve it in Chrome...
[Slot 12] (mohamedzaariy2@il.com) Subscribe API status: 200
[Slot 12] (mohamedzaariy2@il.com) API body: {
  "subscribedLists":  [
    "newsletter_axiosprorata"
  ],
  "optIn":  true,
  "sailthruHid":  "d612ab189fa60870ada4f8fb694ed0b46b1efd943c6a81a96502361bdc5eb28d1bf0febdbdddb8d55731aa14",
  "results":  [
    {
      "listName":  "newsletter_axiosprorata",
      "status":  "NEWSLETTER_SIGNUP_STATUS_CONFIRMATION_REQUIRED",
      "reason":  "NEWSLETTER_SIGNUP_REASON_UNSPECIFIED"
    }
  ],
  "alreadyProcessed":  false
}
[Slot 12] (mohamedzaariy2@il.com) Confirmed: Please check your email to confirm the accepted newsletter subscriptions
{
  email: 'mohamedzaariy2@il.com',
  status: 'success',
  message: 'Please check your email to confirm the accepted newsletter subscriptions',
  nameofnewsletter: 'Axios Pro Rata'
}

[Done] exited with code=0 in 7.616 seconds

[Running] node "c:\Users\ZAARY\Documents\sublistnewsletters\newslettersComposer.js"
[Slot 12] Loaded 10 cookies for mohamedzaariy2l.com
[Slot 12] Clicked Sign up for mohamedzaariy2l.com. If a captcha appears, solve it in Chrome...
[Slot 12] AxiosRunner error: page.waitForResponse: Target page, context or browser has been closed
    at AxiosRunner (c:\Users\ZAARY\Documents\sublistnewsletters\axios.js:82:43)
    at async runAxiosSubscription (c:\Users\ZAARY\Documents\sublistnewsletters\axios.js:156:5) {
  log: []
}
{
  email: 'mohamedzaariy2l.com',
  status: 'error',
  message: 'page.waitForResponse: Target page, context or browser has been closed',
  nameofnewsletter: 'Axios Pro Rata'
}


*/

// runCatSubscription("lastofyo32u@gmail.com", 1).then((result) => {
//   console.log("Standard response:", result);
// });

/*
response :

[Slot 1] Loaded 0 cookies for lastofyo32u@gmail.com
[Slot 1] Clicked #submitBtn for lastofyo32u@gmail.com. Waiting for response...
[Slot 1] (lastofyo32u@gmail.com) Form POST status: 200
[Slot 1] (lastofyo32u@gmail.com) Final URL: https://www.cat.com/en_US/confirmation/eNews-thank-you.html
[Slot 1] (lastofyo32u@gmail.com) Confirmed: Good stuff is headed to your inbox soon. Check your junk mail to be sure it doesn’t get buried.
Standard response: {
  email: 'lastofyo32u@gmail.com',
  status: 'success',
  message: 'Good stuff is headed to your inbox soon. Check your junk mail to be sure it doesn’t get buried.',
  nameofnewsletter: "Cat e-News (Let's Do The Work)"
}


*/



// runConvertKitSubscription("hajaruh255@gmail.com", "ezzzerhg").then(
//   (result) => {
//     console.log("Standard response:", result);
//   }
// );


/**
 

seccesed response :
Standard response: {
  email: 'ofyoulast4@gmail.com',
  status: 'success',
  message: 'created',
  nameofnewsletter: 'Chris Guillebeau (404605)'
}
  not seccesed response :

  Standard response: {
  email: 'ofyoulast48@gmail.com',
  status: 'success',
  message: 'error',
  nameofnewsletter: 'Chris Guillebeau (404605)'
}
 */


// runBrainFoodSubscription("ofyoulast48@gmail.com", 1).then((result) => {
//   console.log("Standard response:", result);
// });

/*
    valid response : 

    Standard response: {
  email: 'ofyoulast48@gmail.com',
  status: 'success',
  message: 'Thanks! I’ve added you to the Sunday Brain Food newsletter.',
  nameofnewsletter: 'Sunday Brain Food'
}

bad response :

    Standard response: {
  email: 'ofyoulast48@gmail.com',
  status: 'error',
  message: '{"consent":{"enabled":false,"url":"https://app.kit.com/forms/consents/eyJfcmFpbHMiOnsiZGF0YSI6NTYyNzEwNzUyLCJleHAiOiIyMDI2LTEyLTEzVDIzOjQxOjAxLjkzMloiLCJwdXIiOiJnZHByX2NvbnNlbnQvY29uc2VudF9saW5rIn19--6aea9e18ec1e5ee7d15ccbf65af4ab2bc9e60564c2efb237d20c55166b8d40a5?redirect=https%3A%2F%2Ffs.blog%2Fcheck-your-email%2F\\u0026response_format=json"},"status":"failed","errors":{"fields":["ip_quarantine"],"messages":["Ip quarantine IP is quarantined"]}}',
  nameofnewsletter: 'Sunday Brain Food'
}

*/

// runIsealSubscription("you@example.com", 1).then((result) => {
//   console.log("Standard response:", result);
// });


/*
    Standard response: {
  email: 'you@example.com',
  status: 'success',
  message: 'Thank you for signing up\nBack to website',
  nameofnewsletter: 'ISEAL Alliance Newsletter'
}
*/



// async function mainWithStandardResponse() {
//   const options = {
//     waitForRecaptchaBeforeClick: true,
//     nameofnewsletter: "Redef",
//     topics: {
//       media: true,
//       fashion: true,
//       sports: true,
//       music: true,
//       tech: true,
//     },
//   };

//   const result = await runRedefSubscription("ofyoulast48@gmail.com", 1, options);
//   console.log("Standard response:", result);
// }

// mainWithStandardResponse().catch((err) => {
//   console.error("Run failed:", err);
// });

/*
    response good : 
    Standard response: {
  email: 'ofyoulast48@gmail.com',
  status: 'success',
  message: 'Thanks for signing up. Please check your email for a confirmation link',
  nameofnewsletter: 'Redef (media, fashion, sports, music, tech)'
}


    response bad :
    Standard response: {
  email: 'ofyoulast48@gmail.com',
  status: 'error',
  message: 'page.waitForTimeout: Target page, context or browser has been closed',
  nameofnewsletter: 'Redef (media, fashion, sports, music, tech)'
}
*/

// runSidebarSubscription("ofyoulast4811@gmail.com").then((result) => {
//   console.log("Standard response:", result);
// });

/**
 
Cookie header: 0 cookies, 0 bytes
Status: 200
{
  "errors": [
    {
      "message": "MEMBER_EXISTS_WITH_EMAIL_ADDRESS",
      "locations": [
        {
          "line": 2,
          "column": 3
        }
      ],
      "path": [
        "addEmailNewsletter"
      ],
      "extensions": {
        "id": "MEMBER_EXISTS_WITH_EMAIL_ADDRESS",
        "message": "A member already exists with the supplied email address.",
        "data": {
          "path": "newsletter_subscribeToNewsletter",
          "message": "A member already exists with the supplied email address."
        },
        "code": "BAD_USER_INPUT"
      }
    }
  ],
  "data": {
    "addEmailNewsletter": null
  }
}
Standard response: {
  email: 'ofyoulast48@gmail.com',
  status: 'error',
  message: 'MEMBER_EXISTS_WITH_EMAIL_ADDRESS',
  nameofnewsletter: 'Sidebar'
}

[Done] exited with code=0 in 1.001 seconds

[Running] node "c:\Users\ZAARY\Documents\sublistnewsletters\newslettersComposer.js"
Cookie header: 0 cookies, 0 bytes
Status: 200
{
  "data": {
    "addEmailNewsletter": {
      "email": "ofyoulast4811@gmail.com",
      "success": {
        "result": "subscribed",
        "id": "dd62c5b4-f737-11f1-8803-b1eb8688b2bc",
        "email_address": "ofyoulast4811@gmail.com",
        "fields": [],
        "status": "PENDING",
        "created_at": "2026-12-13T20:57:53+00:00"
      },
      "error": null,
      "__typename": "NewsletterResponse"
    }
  }
}
Standard response: {
  email: 'ofyoulast4811@gmail.com',
  status: 'success',
  message: 'subscribed - PENDING',
  nameofnewsletter: 'Sidebar'
}


 */

// runTheHereticSubscription("mohamedzaari988322@gmail.com").then((result) => {
//   console.log("Standard response:", result);
// });

/**
 
Cookie header: 0 cookies, 0 bytes
Status: 200
?����id���
��D ��!9ͺ,}��*�+�����|R&�&���
Standard response: {
  email: 'mohamedzaari988322@gmail.com',
  status: 'success',
  message: '\x13?\x00\x00��\x1C��id���\n�\x02�\x17D ��\x06!i\x12\x04\x7F\b9ͺ,}��*\x10�+�\x02\x14��\x14��|R&�&���\x0F',
  nameofnewsletter: 'The Heretic'
}

 */

// async function main() {
//   const result = await runBeehiivSubscription("you@example.com", 1, {
//     snapshotHtml: true,
//   });
//   console.log(result);
// }

// main();


/**
 
    good response :
    {
  email: 'you@example.com',
  status: 'success',
  message: 'Subscribed!',
  nameofnewsletter: 'Wright on Leadership'
}

    bad response :

    {
  email: 'you@example.com',
  status: 'error',
  message: 'Oops, something went wrong.',
  nameofnewsletter: 'Wright on Leadership'
}


 */

// async function main() {
//   const result = await runWsjSubscription("you@example.com", 2, {
//     newsletterId: "502",
//     includeMarketing: true,
//     snapshotHtml: true,
//   });
//   console.log(result);
// }

// main();


/*


    bad response : 
    {
  email: 'you@example.com',
  status: 'error',
  message: 'something went wrong',
  nameofnewsletter: 'WSJ Newsletter (502)'
}
    good response : 

    {
  email: 'you@example.com',
  status: 'success',
  message: 'check your inbox',
  nameofnewsletter: 'WSJ Newsletter (502)'
}
*/


/**
    i need you to write a function call startSubNewsLetterSubscription(emails.txt file read line by line , how many newsletters must be subscribed for each email number "for example if user type 5 each email you pass it to 5 newsletter functions" , number of running function at sametime ) that takes in an email and a newsletter name and then calls the appropriate function based on the newsletter name. The function should return the standard response object from the called function.
    if the email status success save it in file call  okNewSubs.json if not save it in file call failedNewSubs.json in folder call ./subResults 

    startSubNewsLetterSubscription(emails.txt file read line by line , how many newsletters must be subscribed for each email number "for example if user type 5 each email you pass it to 5 newsletter functions" , number of running function at sametime ) => return full json response with list of emails json to section seccess and not seccess like this :
    {
      "success": [
        {
  email: 'you@example.com',
  status: 'success',
  message: 'check your inbox',
  nameofnewsletter: 'WSJ Newsletter (502)'
},],
"failed": [
            {
  email: 'you@example.com',
  status: 'error',
  message: 'something went wrong',
  nameofnewsletter: 'WSJ Newsletter (502)'
}
]
each time we run the function   startSubNewsLetterSubscription you reset the subResults 
    Note : each function take : email , slot number  (chrom profile number)  ... 
 */


const fs = require("fs");
const path = require("path");
const readline = require("readline");

const { runAlJazeeraSubscription } = require("./aljazeera");
const { runAxiosSubscription } = require("./axios");
const { runCatSubscription } = require("./cat");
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
  { name: "Cat e-News", run: (email, slot) => runCatSubscription(email, slot) },
  {
    name: "Chris Guillebeau",
    run: (email) => runConvertKitSubscription(email, "ezzzerhg"), // no slot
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
  { name: "Sidebar", run: (email) => runSidebarSubscription(email) }, // no slot
  { name: "The Heretic", run: (email) => runTheHereticSubscription(email) }, // no slot
  {
    name: "Wright on Leadership",
    run: (email, slot) => runBeehiivSubscription(email, slot, { snapshotHtml: true }),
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
 * @param {number} [options.firstSlot=1]       first Chrome profile number to use
 * @param {boolean} [options.shuffle=false]    pick random newsletters per email
 *                                             (default: first N in registry order)
 * @param {number} [options.taskTimeoutMs=180000]  per-task timeout (0 = off)
 * @param {number} [options.delayMs=0]         pause between tasks on the same slot
 * @returns {Promise<{success: object[], failed: object[]}>}
 */
async function startSubNewsLetterSubscription(
  emailsFile,
  newslettersPerEmail = 1,
  concurrency = 1,
  options = {}
) {
  const { firstSlot = 1, shuffle = false, taskTimeoutMs = 180000, delayMs = 0 } = options;

  // Reset ./subResults on every run
  fs.rmSync(RESULTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const success = [];
  const failed = [];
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
  for (const email of emails) {
    if (!EMAIL_RE.test(email)) {
      failed.push({
        email,
        status: "error",
        message: "Invalid email address (skipped)",
        nameofnewsletter: null,
      });
      continue;
    }
    const picked = (shuffle ? shuffled(NEWSLETTERS) : NEWSLETTERS).slice(0, perEmail);
    for (const newsletter of picked) queue.push({ email, newsletter });
  }
  flush();

  const total = queue.length;
  let done = 0;

  // Each worker owns ONE slot (Chrome profile), so two tasks never
  // use the same profile at the same time.
  async function worker(slot) {
    while (true) {
      const task = queue.shift();
      if (!task) return;
      const { email, newsletter } = task;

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
      console.log(
        `[${done}/${total}] [Slot ${slot}] ${result.status.toUpperCase()} ${email} -> ${result.nameofnewsletter}`
      );

      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  const workerCount = Math.max(1, Math.min(Math.floor(Number(concurrency)) || 1, total || 1));
  await Promise.all(Array.from({ length: workerCount }, (_, i) => worker(firstSlot + i)));

  flush();
  return { success, failed };
}


// CLI:  node startSubNewsLetterSubscription.js emails.txt 5 3
if (require.main === module) {
  const [file = "emails.txt", perEmail = "1", conc = "1"] = process.argv.slice(2);
  startSubNewsLetterSubscription(file, Number(perEmail), Number(conc))
    .then((res) => {
      console.log(`\nDone. success: ${res.success.length}, failed: ${res.failed.length}`);
    })
    .catch((err) => {
      console.error("Run failed:", err);
      process.exit(1);
    });
}

(async () => {
  const res = await startSubNewsLetterSubscription("emails.txt", 5, 3, {
    shuffle: true,   // optional: random newsletters per email
    delayMs: 2000,   // optional: pause between tasks on the same slot
  });
  console.log(res.success.length, "ok /", res.failed.length, "failed");
})();