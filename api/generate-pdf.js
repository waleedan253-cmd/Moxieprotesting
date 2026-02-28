/**
 * API Endpoint: Generate PDF
 * URL: /api/generate-pdf
 * Method: POST
 * Body: { auditId, markdownContent, stage, therapistName, score }
 *
 * Generates a branded PDF using puppeteer-core + @sparticuz/chromium
 * and uploads to Vercel Blob Storage.
 */

import puppeteerCore from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer";
import { put } from "@vercel/blob";
import { getAudit } from "./utils/kv.js";
import {
  ApiError,
  ErrorTypes,
  handleError,
  validateRequired,
  logRequest,
} from "./utils/errors.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { auditId, markdownContent, stage, therapistName, score } = req.body;

    logRequest("generate-pdf", { auditId, stage });

    validateRequired(req.body, ["auditId"]);

    // Fallback: if markdownContent not passed directly, pull from DB
    let content = markdownContent;
    let name = therapistName;
    let auditScore = score;
    let pdfStage = stage;

    if (!content) {
      const audit = await getAudit(auditId);
      if (!audit) {
        throw new ApiError(
          ErrorTypes.AUDIT_NOT_FOUND.message,
          ErrorTypes.AUDIT_NOT_FOUND.statusCode,
          ErrorTypes.AUDIT_NOT_FOUND.code,
        );
      }
      pdfStage = audit.stage3Output ? 3 : audit.stage2Output ? 2 : 1;
      content =
        pdfStage === 3
          ? audit.stage3Output
          : pdfStage === 2
            ? audit.stage2Output
            : audit.stage1Output;
      name = audit.therapistName || "Therapist";
      auditScore = audit.stage1Score || 0;
    }

    const pdfBuffer = await createPDF(content, name, auditScore, pdfStage);

    const stageSuffix = pdfStage === 3 ? "Optimization" : "Audit";
    const safeName = (name || "Therapist").replace(/[^a-zA-Z0-9]/g, "_");
    const filename = `${safeName}_Practice_Edge_${stageSuffix}_${Date.now()}.pdf`;

    const blob = await put(filename, pdfBuffer, {
      access: "public",
      contentType: "application/pdf",
    });

    logRequest("pdf-generated", {
      auditId,
      stage: pdfStage,
      size: pdfBuffer.length,
      url: blob.url,
    });

    return res.status(200).json({
      success: true,
      pdfUrl: blob.url,
      size: pdfBuffer.length,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Convert markdown string to HTML string for PDF rendering
 */
function markdownToHtml(markdown) {
  return (
    markdown
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      // Tables
      .replace(/^\|(.+)\|$/gm, (match) => {
        const cells = match
          .split("|")
          .filter((c) => c.trim() !== "")
          .map((c) => `<td>${c.trim()}</td>`)
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .replace(/(<tr>.*<\/tr>)/gs, "<table>$1</table>")
      // Headings
      .replace(/^### (.+)$/gm, "<h3>$1</h3>")
      .replace(/^## (.+)$/gm, "<h2>$1</h2>")
      .replace(/^# (.+)$/gm, "<h1>$1</h1>")
      // Bold / italic
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      // Checkboxes
      .replace(/☐/g, '<span class="checkbox">☐</span>')
      // Horizontal rule
      .replace(/^---$/gm, "<hr/>")
      // Bullet lists
      .replace(/^- (.+)$/gm, "<li>$1</li>")
      .replace(/(<li>.*<\/li>)/gs, "<ul>$1</ul>")
      // Numbered lists
      .replace(/^\d+\. (.+)$/gm, "<li>$1</li>")
      // Paragraphs
      .replace(/\n\n/g, "</p><p>")
      .replace(/\n/g, "<br/>")
  );
}

/**
 * Build the full branded HTML page for PDF
 */
function buildHtmlPage(markdownContent, therapistName, score, stage) {
  const stageTitle =
    stage === 3 ? "Profile Optimization Delivery" : "Full Profile Audit Report";

  const scoreColor =
    score >= 90
      ? "#10b981"
      : score >= 75
        ? "#3b82f6"
        : score >= 60
          ? "#f59e0b"
          : score >= 45
            ? "#f97316"
            : "#ef4444";

  const bodyHtml = markdownToHtml(markdownContent);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Practice Edge — ${stageTitle}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: 'Inter', sans-serif;
      font-size: 13px;
      color: #1a1a1a;
      line-height: 1.7;
      background: #fff;
    }

    /* ── Cover Page ── */
    .cover {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #064e3b 0%, #065f46 50%, #047857 100%);
      color: white;
      text-align: center;
      padding: 60px 40px;
      page-break-after: always;
    }
    .cover-logo {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 4px;
      text-transform: uppercase;
      color: #6ee7b7;
      margin-bottom: 48px;
    }
    .cover h1 {
      font-size: 36px;
      font-weight: 800;
      margin-bottom: 12px;
      line-height: 1.2;
    }
    .cover h2 {
      font-size: 18px;
      font-weight: 400;
      color: #a7f3d0;
      margin-bottom: 48px;
    }
    .cover-score {
      width: 140px;
      height: 140px;
      border-radius: 50%;
      background: ${scoreColor};
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      margin: 0 auto 48px;
      box-shadow: 0 0 0 12px rgba(255,255,255,0.1);
    }
    .cover-score-num {
      font-size: 48px;
      font-weight: 800;
      line-height: 1;
    }
    .cover-score-label {
      font-size: 12px;
      opacity: 0.8;
      margin-top: 4px;
    }
    .cover-meta {
      font-size: 12px;
      color: #6ee7b7;
      margin-top: 48px;
    }
    .cover-meta p { margin-bottom: 4px; }

    /* ── Content Pages ── */
    .content {
      padding: 40px 50px;
      max-width: 800px;
      margin: 0 auto;
    }

    h1 {
      font-size: 22px;
      font-weight: 800;
      color: #065f46;
      border-bottom: 2px solid #065f46;
      padding-bottom: 8px;
      margin: 32px 0 16px;
    }
    h2 {
      font-size: 17px;
      font-weight: 700;
      color: #065f46;
      margin: 24px 0 12px;
    }
    h3 {
      font-size: 14px;
      font-weight: 600;
      color: #374151;
      margin: 16px 0 8px;
    }

    p { margin-bottom: 12px; }

    strong { color: #065f46; font-weight: 700; }
    em { color: #374151; font-style: italic; }

    ul {
      padding-left: 20px;
      margin-bottom: 12px;
    }
    ul li { margin-bottom: 6px; }

    hr {
      border: none;
      border-top: 1px solid #e5e7eb;
      margin: 24px 0;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0;
      font-size: 12px;
    }
    th {
      background: #065f46;
      color: white;
      padding: 10px 12px;
      text-align: left;
      font-weight: 600;
    }
    td {
      padding: 9px 12px;
      border-bottom: 1px solid #e5e7eb;
    }
    tr:nth-child(even) td { background: #f9fafb; }

    .checkbox {
      color: #065f46;
      font-weight: 700;
    }

    /* ── Page Header / Footer (printed) ── */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 50px;
      border-bottom: 1px solid #e5e7eb;
      font-size: 10px;
      color: #6b7280;
    }
    .page-header-brand { color: #065f46; font-weight: 700; }

    .page-footer {
      display: flex;
      justify-content: space-between;
      padding: 12px 50px;
      border-top: 1px solid #e5e7eb;
      font-size: 10px;
      color: #9ca3af;
      margin-top: 40px;
    }

    @media print {
      .cover { page-break-after: always; }
      h1 { page-break-before: auto; }
      table { page-break-inside: avoid; }
    }
  </style>
</head>
<body>

  <!-- Cover Page -->
  <div class="cover">
    <div class="cover-logo">Practice Edge</div>
    <h1>${stageTitle}</h1>
    <h2>${therapistName}</h2>
    <div class="cover-score">
      <div class="cover-score-num">${score}</div>
      <div class="cover-score-label">/100</div>
    </div>
    <div class="cover-meta">
      <p>Generated: ${new Date().toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })}</p>
      <p>Delivered by Clarity Design Co</p>
      <p>support@claritydesignco.com</p>
    </div>
  </div>

  <!-- Page Header -->
  <div class="page-header">
    <span class="page-header-brand">Practice Edge</span>
    <span>${therapistName} — ${stageTitle}</span>
  </div>

  <!-- Main Content -->
  <div class="content">
    <p>${bodyHtml}</p>
  </div>

  <!-- Page Footer -->
  <div class="page-footer">
    <span>Practice Edge | Delivered by Clarity Design Co | claritydesignco.com</span>
    <span>support@claritydesignco.com</span>
  </div>

</body>
</html>`;
}

/**
 * Generate PDF buffer using puppeteer-core + @sparticuz/chromium
 */
async function createPDF(markdownContent, therapistName, score, stage) {
  let browser = null;
  const isLocal = !process.env.VERCEL;

  try {
    if (isLocal) {
      browser = await puppeteer.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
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
    const html = buildHtmlPage(markdownContent, therapistName, score, stage);

    await page.setContent(html, { waitUntil: "networkidle0" });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: {
        top: "0mm",
        bottom: "0mm",
        left: "0mm",
        right: "0mm",
      },
    });

    await browser.close();
    return pdfBuffer;
  } catch (err) {
    if (browser) {
      try {
        await browser.close();
      } catch (_) {}
    }
    console.error("PDF creation error:", err);
    throw new Error("Failed to create PDF: " + err.message);
  }
}
