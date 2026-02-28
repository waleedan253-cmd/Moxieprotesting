/**
 * API Endpoint: Create Full Audit with SSE Streaming
 * URL: /api/create-audit
 * Method: POST
 * Body: { profileUrl: string, userEmail: string, referralCode?: string }
 *
 * Streams audit results token-by-token via Server-Sent Events (SSE).
 * Frontend reads the stream and renders results in real time.
 */

import puppeteerCore from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer";
import { generateStage1Stream } from "./utils/claude.js";
import {
  saveAudit,
  getAuditByUrl,
  getAudit,
  checkRateLimit,
  getOrCreateUser,
  updateUser,
  getUserByReferralCode,
  incrementReferral,
  getReferralCreditAmount,
} from "./utils/kv.js";
import {
  ApiError,
  ErrorTypes,
  handleError,
  validateRequired,
  isValidEmail,
  isValidPsychologyTodayUrl,
  getClientIp,
  logRequest,
} from "./utils/errors.js";

// Disable default body parser so we can control response ourselves
export const config = {
  api: {
    bodyParser: true,
    responseLimit: false, // allow long-running SSE responses
  },
};

/**
 * SSE helper — write a typed event to the response
 */
function sendSSE(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // ── Set SSE headers ────────────────────────────────────────────────────────
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable Nginx buffering
  res.flushHeaders();

  // Keep-alive ping every 15 s so the connection is not dropped
  const keepAlive = setInterval(() => {
    res.write(": ping\n\n");
  }, 15000);

  const done = () => {
    clearInterval(keepAlive);
    res.end();
  };

  try {
    const { profileUrl, userEmail, referralCode } = req.body;

    logRequest("create-audit-stream", {
      userEmail,
      profileUrl,
      email: userEmail,
    });

    // ── Validation ─────────────────────────────────────────────────────────
    sendSSE(res, "status", {
      step: "validating",
      message: "Validating input…",
    });

    validateRequired(req.body, ["profileUrl", "userEmail"]);

    if (!isValidEmail(userEmail)) {
      sendSSE(res, "error", {
        code: "INVALID_EMAIL",
        message: ErrorTypes.INVALID_EMAIL.message,
      });
      return done();
    }

    if (!isValidPsychologyTodayUrl(profileUrl)) {
      sendSSE(res, "error", {
        code: "INVALID_URL",
        message: ErrorTypes.INVALID_URL.message,
      });
      return done();
    }

    // ── Rate limit ─────────────────────────────────────────────────────────
    const clientIp = getClientIp(req);
    let rateLimit = { allowed: true, remaining: 3 };
    try {
      rateLimit = await checkRateLimit(clientIp);
    } catch (_) {
      // default to allowed if Redis is down
    }

    // ── Cache check ────────────────────────────────────────────────────────
    const existingAuditId = await getAuditByUrl(profileUrl);
    if (existingAuditId) {
      const existingAudit = await getAudit(existingAuditId);
      if (
        existingAudit &&
        Date.now() < existingAudit.expiresAt &&
        existingAudit.stage1Output
      ) {
        sendSSE(res, "cached", {
          auditId: existingAudit.id,
          auditData: existingAudit.auditData,
          stage1Output: existingAudit.stage1Output,
          message: "Returning cached results.",
        });
        sendSSE(res, "done", { auditId: existingAudit.id });
        return done();
      }
    }

    // ── User / referral ────────────────────────────────────────────────────
    const user = await getOrCreateUser(userEmail);
    if (referralCode && !user.referredBy) {
      const referrer = await getUserByReferralCode(referralCode);
      if (referrer && referrer.email !== userEmail) {
        const creditAmount = getReferralCreditAmount(referrer.referralCount);
        await incrementReferral(referrer.email, creditAmount);
        await updateUser(userEmail, { referredBy: referrer.email });
      }
    }

    // ── Scrape ─────────────────────────────────────────────────────────────
    sendSSE(res, "status", {
      step: "scraping",
      message: "Fetching your Psychology Today profile…",
    });

    let profileData;

    try {
      profileData = await scrapeProfile(profileUrl);
      sendSSE(res, "status", {
        step: "scraping",
        message: `Scraped: name="${profileData.name}" headline="${profileData.headline}" aboutMe="${profileData.aboutMe?.substring(0, 50)}" specialties=${profileData.specialties?.length}`,
      });
    } catch (scrapeErr) {
      sendSSE(res, "error", {
        code: "SCRAPING_FAILED",
        message: scrapeErr.message || ErrorTypes.SCRAPING_FAILED.message,
      });
      return done();
    }
    const therapistName = profileData.name || "Therapist";
    const sessionRate = extractSessionRate(profileData.sessionFee) || 150;
    const profileText = JSON.stringify(profileData);

    if (!profileData.name) {
      sendSSE(res, "error", {
        code: "INSUFFICIENT_DATA",
        message:
          "Unable to extract sufficient profile data. The profile may be incomplete or private.",
      });

      return done();
    }

    sendSSE(res, "status", {
      step: "analyzing",
      message: "Analyzing your profile with AI…",
    });

    // ── Stream Claude response ─────────────────────────────────────────────
    let fullText = "";
    try {
      const stream = await generateStage1Stream(
        profileText,
        therapistName,
        sessionRate,
      );

      for await (const chunk of stream) {
        if (
          chunk.type === "content_block_delta" &&
          chunk.delta?.type === "text_delta"
        ) {
          const token = chunk.delta.text;
          fullText += token;
          sendSSE(res, "token", { text: token });
        }
      }
    } catch (aiErr) {
      console.error("Claude streaming error:", aiErr);
      sendSSE(res, "error", {
        code: "CLAUDE_API_ERROR",
        message: ErrorTypes.CLAUDE_API_ERROR.message,
      });
      return done();
    }

    // ── Parse the accumulated JSON ─────────────────────────────────────────

    const stage1Score = (() => {
      const match = fullText.match(/Overall Score:\s*(\d+)\/100/);
      return match ? parseInt(match[1]) : 0;
    })();
    sendSSE(res, "status", { step: "saving", message: "Saving your audit…" });

    // ── Persist ────────────────────────────────────────────────────────────

    const savedAudit = await saveAudit({
      profileUrl,
      userEmail,
      profileText,
      stage1Output: fullText,
      therapistName,
      sessionRate,
      stage1Score,
    });

    // ── Email (non-blocking) ───────────────────────────────────────────────
    import("./utils/email.js")
      .then(({ sendAuditEmail }) =>
        sendAuditEmail(userEmail, fullText, savedAudit.id),
      )
      .catch((e) => console.error("Email send failed:", e));

    // ── Final event ────────────────────────────────────────────────────────
    sendSSE(res, "done", {
      auditId: savedAudit.id,
      remainingAudits: rateLimit?.remaining ?? 0,
      referralCode: user.referralCode,
    });

    return done();
  } catch (err) {
    console.error("Unhandled stream error:", err);
    sendSSE(res, "error", {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred. Please try again.",
    });
    return done();
  }
}

// ─── JSON parser (same logic as before) ──────────────────────────────────────
function parseAuditJSON(raw) {
  let text = raw
    .replace(/```json\s*/g, "")
    .replace(/```\s*/g, "")
    .trim();

  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last === -1) throw new Error("No JSON braces found");

  let json = text.substring(first, last + 1);
  json = json.replace(/,(\s*[}\]])/g, "$1");

  const parsed = JSON.parse(json);
  if (!parsed.overallScore || !parsed.performanceLevel)
    throw new Error("Missing required fields");

  return parsed;
}

function extractSessionRate(feeText) {
  if (!feeText) return 150;
  const match = feeText.match(/\$(\d+)/);
  return match ? parseInt(match[1]) : 150;
}

// ─── Scraper (unchanged from original) ───────────────────────────────────────
async function scrapeProfile(url) {
  let browser = null;
  try {
    const isLocal = !process.env.VERCEL;

    if (isLocal) {
      browser = await puppeteer.launch({
        headless: "new",
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-blink-features=AutomationControlled",
          "--disable-infobars",
          "--window-size=1366,768",
          "--disable-dev-shm-usage",
        ],
        ignoreDefaultArgs: ["--enable-automation"],
      });
    } else {
      browser = await puppeteerCore.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
      });
    }

    const page = await browser.newPage();

    await page.setViewport({ width: 1366, height: 768 });
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    );

    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => false });
      Object.defineProperty(navigator, "plugins", {
        get: () => [
          { name: "Chrome PDF Plugin" },
          { name: "Chrome PDF Viewer" },
          { name: "Native Client" },
        ],
      });
      Object.defineProperty(navigator, "languages", {
        get: () => ["en-US", "en"],
      });
      Object.defineProperty(navigator, "platform", { get: () => "Win32" });
      window.chrome = {
        runtime: {},
        loadTimes: () => {},
        csi: () => {},
        app: {},
      };
    });

    await page.setExtraHTTPHeaders({
      "Accept-Language": "en-US,en;q=0.9",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Encoding": "gzip, deflate, br",
      Connection: "keep-alive",
      "Upgrade-Insecure-Requests": "1",
    });

    let navigated = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
        navigated = true;
        break;
      } catch (e) {
        if (attempt < 3)
          await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }

    if (!navigated) {
      throw new ApiError(
        "Psychology Today profile could not be reached after 3 attempts.",
        503,
        "SCRAPING_TIMEOUT",
      );
    }

    await new Promise((r) => setTimeout(r, 1500));

    await page
      .waitForSelector('h1, [data-test="provider-name"]', { timeout: 15000 })
      .catch(() => {});

    // TEMP DEBUG: dump raw HTML to see actual page structure
    const rawHTML = await page.evaluate(() => document.body.innerHTML);
    console.log("=== RAW HTML SAMPLE ===");
    console.log(rawHTML.substring(0, 15000));
    console.log("=== SEARCHING FOR ABOUT ===");
    const aboutIdx = rawHTML.toLowerCase().indexOf("about");
    if (aboutIdx > -1)
      console.log(rawHTML.substring(aboutIdx - 100, aboutIdx + 500));
    console.log("=== END ===");
    const profileData = await page.evaluate(() => {
      // PRIMARY: Extract from JSON-LD (loads instantly, no hydration needed)
      const jsonLdScript = document.querySelector(
        'script[type="application/ld+json"]',
      );
      let ldData = {};
      if (jsonLdScript) {
        try {
          ldData = JSON.parse(jsonLdScript.textContent);
        } catch (_) {}
      }

      // Extract knowsAbout (specialties) from JSON-LD
      const specialtiesRaw = ldData.knowsAbout || "";
      const specialties = specialtiesRaw
        ? specialtiesRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      // Extract languages
      const languagesRaw = ldData.knowsLanguage || "";
      const languages = languagesRaw
        ? Array.isArray(languagesRaw)
          ? languagesRaw
          : [languagesRaw]
        : [];

      // Extract credentials from jobTitle
      const credentials = ldData.honorificSuffix || ldData.jobTitle || "";

      // Extract education
      const education = ldData.alumniOf
        ? Array.isArray(ldData.alumniOf)
          ? ldData.alumniOf.map((e) => e?.name || e).filter(Boolean)
          : [ldData.alumniOf?.name || ldData.alumniOf]
        : [];

      // SECONDARY: Try DOM for fields not in JSON-LD
      const getText = (sel) => {
        const el = document.querySelector(sel);
        return el ? el.textContent.trim() : "";
      };
      const trySelectors = (sels) => {
        for (const s of sels) {
          const t = getText(s);
          if (t) return t;
        }
        return "";
      };

      const headline = trySelectors([
        '[data-test="provider-statement"]',
        ".profile-statement",
        ".statement-text",
        ".profile-tagline",
        '[class*="statement"]',
        '[class*="Statement"]',
      ]);

      const aboutMe = trySelectors([
        '[data-test="about-me-text"]',
        '[data-test="provider-bio"]',
        "#about-me-text",
        ".about-me-text",
        '[class*="bio-text"]',
        '[class*="AboutMe"]',
        '[class*="about-me"]',
      ]);

      const sessionFee = trySelectors([
        '[data-test="session-fee"]',
        ".session-fee",
        '[class*="fee"]',
        '[class*="Fee"]',
      ]);

      return {
        name: ldData.name || getText("h1") || "",
        credentials,
        location: ldData.address
          ? `${ldData.address.addressLocality || ""}, ${ldData.address.addressRegion || ""}`
              .trim()
              .replace(/^,\s*|,\s*$/, "")
          : "",
        headline,
        aboutMe,
        photoUrl: ldData.image || "",
        specialties,
        issues: specialties, // PT uses same field
        treatmentApproach: "",
        treatmentMethods: [],
        clientFocus: [],
        ageGroups: [],
        sessionType: [],
        sessionFee,
        insurance: [],
        yearsExperience: "",
        licenseNumber:
          ldData.hasCertification?.certificationIdentification || "",
        education,
        languages,
        website: ldData.url || "",
        profileUrl: window.location.href,
        scrapedAt: new Date().toISOString(),
      };
    });

    try {
      await closeBrowser(browser);
    } catch (_) {}

    if (!profileData.name && !profileData.aboutMe && !profileData.headline) {
      throw new ApiError(
        "Failed to extract profile data. The profile may be private or unavailable.",
        500,
        "SCRAPING_FAILED",
      );
    }

    return profileData;
  } catch (err) {
    if (browser) {
      try {
        await browser.close();
      } catch (_) {}
    }
    if (err instanceof ApiError) throw err;
    console.error("Scraping error:", err);
    throw new ApiError(
      ErrorTypes.SCRAPING_FAILED.message,
      ErrorTypes.SCRAPING_FAILED.statusCode,
      ErrorTypes.SCRAPING_FAILED.code,
    );
  }
}
// ─── Safe browser close helper (Windows-compatible) ──────────────────────────
async function closeBrowser(browser) {
  if (!browser) return;
  try {
    const pages = await browser.pages();
    await Promise.all(pages.map((p) => p.close().catch(() => {})));
    await browser.close();
  } catch (_) {
    try {
      browser.process()?.kill("SIGKILL");
    } catch (_) {}
  }
}
