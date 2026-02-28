/**
 * Email Utilities using Resend
 * Supports both Stage 1 markdown output and JSON audit data
 */

import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

/**
 * Send audit results email
 * @param {string} recipientEmail - User's email
 * @param {string|Object} auditData - Markdown string (Stage 1) or JSON object (old flow)
 * @param {string} auditId - The audit ID for viewing online
 */
export async function sendAuditEmail(recipientEmail, auditData, auditId) {
  try {
    console.log("📧 Email Service - Starting");
    console.log("📧 Recipient:", recipientEmail);
    console.log("📧 Audit ID:", auditId);
    console.log("📧 API Key exists:", !!process.env.RESEND_API_KEY);
    console.log(
      "📧 API Key preview:",
      process.env.RESEND_API_KEY?.substring(0, 10) + "...",
    );

    // Handle both markdown string (Stage 1) and JSON object (old flow)
    const isMarkdown = typeof auditData === "string";
    const scoreMatch = isMarkdown
      ? auditData.match(/Overall Score:\s*(\d+)\/100/)
      : null;
    const score = isMarkdown
      ? scoreMatch
        ? parseInt(scoreMatch[1])
        : null
      : auditData?.overallScore;

    // Validate inputs
    if (!recipientEmail || !auditData) {
      console.error("❌ Invalid email parameters:", {
        hasRecipient: !!recipientEmail,
        hasAuditData: !!auditData,
        hasScore: !!score,
      });
      return { success: false, error: "Invalid parameters" };
    }

    // Validate API key
    if (!process.env.RESEND_API_KEY) {
      console.error("❌ RESEND_API_KEY is not set in environment variables");
      return { success: false, error: "Email service not configured" };
    }

    console.log("📧 Generating email HTML...");
    const emailHtml = isMarkdown
      ? generateMarkdownEmailHtml(auditData, auditId, score)
      : generateAuditEmailHtml(auditData, auditId);
    console.log("📧 HTML generated, length:", emailHtml.length);

    console.log("📧 Calling Resend API...");
    const { data, error } = await resend.emails.send({
      from: "PT Profile Audit <onboarding@resend.dev>",
      to: [recipientEmail],
      subject: `Your Psychology Today Profile Audit Results${score ? ` - Score: ${score}/100` : ""}`,
      html: emailHtml,
    });

    if (error) {
      console.error("❌ Resend API error:", error);
      return { success: false, error: error.message || JSON.stringify(error) };
    }

    console.log("✅ Email sent successfully!");
    console.log("✅ Message ID:", data.id);
    return { success: true, messageId: data.id };
  } catch (error) {
    console.error("❌ Email exception caught:", error);
    console.error("❌ Error type:", error.constructor.name);
    console.error("❌ Error message:", error.message);
    console.error("❌ Error stack:", error.stack?.split("\n").slice(0, 3));
    return { success: false, error: error.message };
  }
}

/**
 * Send payment confirmation email with PDF download link
 */
export async function sendPaymentConfirmationEmail(
  recipientEmail,
  markdownOrData,
  auditId,
  pdfUrl,
  stage = 2,
) {
  try {
    if (!process.env.RESEND_API_KEY) {
      return { success: false, error: "Email service not configured" };
    }

    const baseUrl = process.env.BASE_URL || "http://localhost:3000";
    const resultsUrl = `${baseUrl}/results?id=${auditId}`;

    const subjectMap = {
      2: "Your Full Audit Report is Ready — Practice Edge",
      3: "Your Profile Optimization Delivery is Ready — Practice Edge",
    };

    const { data, error } = await resend.emails.send({
      from: "Practice Edge <audit@claritydesignco.com>",
      to: [recipientEmail],
      subject: subjectMap[stage] || "Your Practice Edge Report is Ready",
      html: generateStageConfirmationHtml(
        markdownOrData,
        auditId,
        pdfUrl,
        resultsUrl,
        stage,
      ),
    });

    if (error) {
      console.error("Resend error:", error);
      return { success: false, error: error.message };
    }

    return { success: true, messageId: data.id };
  } catch (error) {
    console.error("Payment confirmation email error:", error);
    return { success: false, error: error.message };
  }
}

// ─── Email HTML Generators ────────────────────────────────────────────────────

/**
 * Generate HTML email for Stage 1 markdown audit output
 */
function generateMarkdownEmailHtml(markdownText, auditId, score) {
  const baseUrl = process.env.BASE_URL || "http://localhost:3000";
  const resultsUrl = `${baseUrl}/results?id=${auditId}`;

  // Convert basic markdown to safe inline HTML for email clients
  const htmlContent = markdownText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(
      /^#{1,2} (.+)$/gm,
      "<h2 style='color:#1f2937;margin:20px 0 8px 0;font-size:18px;font-weight:700;'>$1</h2>",
    )
    .replace(
      /^#{3,} (.+)$/gm,
      "<h3 style='color:#374151;margin:16px 0 6px 0;font-size:16px;font-weight:600;'>$1</h3>",
    )
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(
      /^- (.+)$/gm,
      "<li style='margin-bottom:6px;color:#4b5563;'>$1</li>",
    )
    .replace(
      /---/g,
      "<hr style='border:none;border-top:1px solid #e5e7eb;margin:20px 0;'>",
    )
    .replace(
      /\n\n/g,
      "</p><p style='margin:12px 0;color:#4b5563;line-height:1.7;font-size:14px;'>",
    )
    .replace(/\n/g, "<br>");

  const scoreColor = score ? getScoreColor(score) : "#6b7280";

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Profile Audit Results</title>
</head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background-color:#f3f4f6;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" style="max-width:600px;" cellpadding="0" cellspacing="0">

          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#10b981 0%,#059669 100%);padding:40px 30px;border-radius:12px 12px 0 0;text-align:center;">
              <h1 style="color:#ffffff;margin:0;font-size:26px;font-weight:700;">🎯 Your PT Profile Audit Results</h1>
              <p style="color:#d1fae5;margin:10px 0 0 0;font-size:15px;">Psychology Today Profile Analysis by Practice Edge</p>
            </td>
          </tr>

          <!-- Score Banner -->
          ${
            score
              ? `
          <tr>
            <td style="background:#ffffff;padding:30px;text-align:center;border-bottom:1px solid #f3f4f6;">
              <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
                <tr>
                  <td style="background:${scoreColor};width:90px;height:90px;border-radius:45px;text-align:center;vertical-align:middle;">
                    <div style="color:#ffffff;">
                      <div style="font-size:34px;font-weight:700;line-height:1;">${score}</div>
                      <div style="font-size:12px;opacity:0.85;">/100</div>
                    </div>
                  </td>
                </tr>
              </table>
              <p style="color:#6b7280;margin:12px 0 0 0;font-size:15px;">Overall Score</p>
            </td>
          </tr>`
              : ""
          }

          <!-- Audit Content -->
          <tr>
            <td style="background:#ffffff;padding:30px;">
              <p style="margin:0 0 12px 0;color:#4b5563;line-height:1.7;font-size:14px;">${htmlContent}</p>
            </td>
          </tr>

          <!-- CTA -->
          <tr>
            <td style="background:#f9fafb;padding:30px;text-align:center;border-top:1px solid #e5e7eb;">
              <p style="color:#374151;margin:0 0 16px 0;font-size:15px;font-weight:600;">Ready to get the full audit doc?</p>
              <a href="${resultsUrl}" style="display:inline-block;background:#10b981;color:#ffffff;padding:14px 36px;text-decoration:none;border-radius:8px;font-size:16px;font-weight:700;">View Full Results Online →</a>
              <p style="color:#9ca3af;margin:12px 0 0 0;font-size:13px;">Click above to view your results and unlock the full $14.99 audit doc</p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 0;text-align:center;">
              <p style="color:#9ca3af;margin:0;font-size:12px;">© ${new Date().getFullYear()} Practice Edge by Clarity Design Co · ${new Date().toLocaleDateString()}</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Generate HTML email for full JSON audit (old/paid flow)
 */
function generateAuditEmailHtml(auditData, auditId) {
  const baseUrl = process.env.BASE_URL || "http://localhost:3000";
  const resultsUrl = `${baseUrl}/results?id=${auditId}`;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Profile Audit Results</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f3f4f6;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f3f4f6; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" style="max-width: 600px;" cellpadding="0" cellspacing="0">

          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 40px 30px; border-radius: 12px 12px 0 0; text-align: center;">
              <h1 style="color: #ffffff; margin: 0; font-size: 28px; font-weight: 700;">🎯 Your Profile Audit Results</h1>
              <p style="color: #e0e7ff; margin: 10px 0 0 0; font-size: 16px;">Psychology Today Profile Analysis</p>
            </td>
          </tr>

          <!-- Overall Score -->
          <tr>
            <td style="background: #ffffff; padding: 40px 30px; text-align: center;">
              <table cellpadding="0" cellspacing="0" style="margin: 0 auto;">
                <tr>
                  <td style="background:${getScoreColor(auditData.overallScore)};width:120px;height:120px;border-radius:60px;text-align:center;vertical-align:middle;">
                    <div style="color:#ffffff;">
                      <div style="font-size:48px;font-weight:700;line-height:1;">${auditData.overallScore}</div>
                      <div style="font-size:14px;opacity:0.9;">/100</div>
                    </div>
                  </td>
                </tr>
              </table>
              <h2 style="color: #1f2937; margin: 24px 0 10px 0; font-size: 24px; font-weight: 700;">${auditData.performanceLevel}</h2>
              <p style="color: #6b7280; margin: 0; font-size: 16px; line-height: 1.6;">${auditData.executiveSummary?.currentState || "Your profile has been analyzed."}</p>
            </td>
          </tr>

          <!-- Key Findings -->
          ${
            auditData.executiveSummary?.keyFindings?.length
              ? `
          <tr>
            <td style="background: #ffffff; padding: 0 30px 30px 30px;">
              <h3 style="color: #1f2937; margin: 0 0 16px 0; font-size: 20px; font-weight: 700;">🔍 Key Findings</h3>
              <ul style="color: #4b5563; margin: 0; padding-left: 20px; line-height: 1.8;">
                ${auditData.executiveSummary.keyFindings.map((f) => `<li style="margin-bottom: 8px;">${f}</li>`).join("")}
              </ul>
              ${
                auditData.executiveSummary?.potentialImpact
                  ? `<div style="margin-top: 20px; padding: 16px; background-color: #ecfdf5; border-left: 4px solid #10b981; border-radius: 4px;">
                <p style="color: #065f46; margin: 0; font-weight: 600;">💰 ${auditData.executiveSummary.potentialImpact}</p>
              </div>`
                  : ""
              }
            </td>
          </tr>`
              : ""
          }

          <!-- Top 3 Critical Issues -->
          ${
            auditData.criticalIssues?.length
              ? `
          <tr>
            <td style="background: #fef2f2; padding: 30px;">
              <h3 style="color: #991b1b; margin: 0 0 20px 0; font-size: 20px; font-weight: 700;">⚠️ Top Critical Issues</h3>
              ${auditData.criticalIssues
                .slice(0, 3)
                .map(
                  (issue, i) => `
                <div style="margin-bottom: 16px; padding: 16px; background-color: #ffffff; border-left: 4px solid ${getSeverityColor(issue.severity)}; border-radius: 6px;">
                  <h4 style="margin: 0 0 10px 0; color: #1f2937; font-size: 16px; font-weight: 700;">${i + 1}. ${issue.title}</h4>
                  <p style="margin: 0 0 8px 0; color: #6b7280; font-size: 14px;"><strong style="color:#374151;">Impact:</strong> ${issue.impact}</p>
                  <p style="margin: 0; color: #059669; font-size: 14px;"><strong style="color:#047857;">Fix:</strong> ${issue.recommendation}</p>
                </div>`,
                )
                .join("")}
            </td>
          </tr>`
              : ""
          }

          <!-- Revenue Opportunity -->
          ${
            auditData.revenueOpportunity
              ? `
          <tr>
            <td style="background: #ecfdf5; padding: 30px; border-top: 3px solid #10b981;">
              <h3 style="color: #065f46; margin: 0 0 16px 0; font-size: 20px; font-weight: 700;">💰 Revenue Opportunity</h3>
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding: 12px; background: #ffffff; border-radius: 6px; width: 48%;">
                    <p style="margin: 0 0 4px 0; color: #6b7280; font-size: 12px; font-weight: 600; text-transform: uppercase;">Monthly Potential</p>
                    <p style="margin: 0; color: #047857; font-size: 20px; font-weight: 700;">${auditData.revenueOpportunity.monthlyRevenuePotential || "—"}</p>
                  </td>
                  <td style="width: 4%;"></td>
                  <td style="padding: 12px; background: #ffffff; border-radius: 6px; width: 48%;">
                    <p style="margin: 0 0 4px 0; color: #6b7280; font-size: 12px; font-weight: 600; text-transform: uppercase;">Annual Potential</p>
                    <p style="margin: 0; color: #047857; font-size: 20px; font-weight: 700;">${auditData.revenueOpportunity.annualRevenuePotential || "—"}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
              : ""
          }

          <!-- CTA -->
          <tr>
            <td style="background: #ffffff; padding: 40px 30px; text-align: center; border-radius: 0 0 12px 12px;">
              <a href="${resultsUrl}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; padding: 16px 40px; text-decoration: none; border-radius: 8px; font-size: 18px; font-weight: 700;">View Full Audit Report</a>
              <p style="color: #6b7280; margin: 16px 0 0 0; font-size: 14px;">Click above to see your complete analysis with actionable recommendations</p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 0; text-align: center;">
              <p style="color: #9ca3af; margin: 0; font-size: 12px;">© ${new Date().getFullYear()} PT Profile Audit · Generated ${new Date().toLocaleDateString()}</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Generate payment confirmation email HTML
 */
function generateStageConfirmationHtml(
  markdownOrData,
  auditId,
  pdfUrl,
  resultsUrl,
  stage,
) {
  const isStage2 = stage === 2;
  const isStage3 = stage === 3;

  const titleMap = {
    2: "🎉 Your Full Audit Report is Ready!",
    3: "🎉 Your Profile Optimization Delivery is Ready!",
  };

  const descMap = {
    2: "Your complete Psychology Today profile audit doc has been generated and is ready to download.",
    3: "Your copy-paste ready optimized profile has been delivered. Everything you need is inside.",
  };

  const includesMap = {
    2: [
      "Full scoring breakdown across all 6 sections",
      "Target audience and market opportunity analysis",
      "Competitive analysis with local therapists",
      "Revenue impact projections",
      "Optimization preview — headline + About Me sneak peek",
      "What full optimization includes ($297 Stage 3)",
    ],
    3: [
      "3 optimized headline options (copy-paste ready)",
      "Full About section rewrite (300-400 words, 2:1 you/your ratio)",
      "Focused specialties list with removal list",
      "Pricing and insurance language",
      "Contact and consultation copy",
      "Implementation guide with checkboxes",
      "SEO keyword strategy",
      "Before and after summary",
      "30-day support included",
    ],
  };

  const includes = includesMap[stage] || includesMap[2];
  const title = titleMap[stage] || titleMap[2];
  const desc = descMap[stage] || descMap[2];

  return `
<div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">

  <!-- Header -->
  <div style="background:linear-gradient(135deg,#064e3b,#065f46);padding:40px;text-align:center;">
    <div style="font-size:12px;font-weight:700;letter-spacing:4px;text-transform:uppercase;color:#6ee7b7;margin-bottom:20px;">
      PRACTICE EDGE
    </div>
    <div style="font-size:22px;font-weight:800;color:white;margin-bottom:8px;">
      ${isStage2 ? "Full Audit Report" : "Profile Optimization Delivery"}
    </div>
    <div style="font-size:13px;color:#a7f3d0;">
      Delivered by Clarity Design Co
    </div>
  </div>

  <!-- Body -->
  <div style="padding:36px 32px;">
    <h2 style="color:#065f46;font-size:20px;margin-bottom:10px;">${title}</h2>
    <p style="color:#374151;font-size:14px;margin-bottom:28px;line-height:1.6;">${desc}</p>

    <!-- CTA Buttons -->
    <div style="margin-bottom:28px;">
      ${
        pdfUrl
          ? `<a href="${pdfUrl}"
              style="display:inline-block;background:#065f46;color:white;padding:14px 28px;
                     border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;
                     margin-bottom:12px;margin-right:12px;">
              📄 Download PDF Report
            </a>`
          : ""
      }
      <a href="${resultsUrl}"
         style="display:inline-block;background:#f3f4f6;color:#374151;padding:14px 28px;
                border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
        View Online →
      </a>
    </div>

    <!-- Includes list -->
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:20px 24px;margin-bottom:28px;">
      <p style="font-weight:700;color:#065f46;margin-bottom:12px;font-size:14px;">
        ${isStage2 ? "What's in your Full Audit Report:" : "What's in your Optimization Delivery:"}
      </p>
      <ul style="color:#374151;padding-left:18px;margin:0;">
        ${includes.map((item) => `<li style="margin-bottom:6px;font-size:13px;">${item}</li>`).join("")}
      </ul>
    </div>

    <!-- Support note -->
    <div style="background:#fafafa;border:1px solid #e5e7eb;border-radius:10px;padding:16px 20px;">
      <p style="color:#374151;font-size:13px;margin:0;">
        ${
          isStage3
            ? `<strong>30-day support included.</strong> Email <a href="mailto:support@claritydesignco.com" style="color:#065f46;">support@claritydesignco.com</a> with any implementation questions. We respond within 24 hours on weekdays.`
            : `Questions? Email <a href="mailto:support@claritydesignco.com" style="color:#065f46;">support@claritydesignco.com</a> — we respond within 24 hours.`
        }
      </p>
    </div>
  </div>

  <!-- Footer -->
  <div style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;
              text-align:center;font-size:11px;color:#9ca3af;">
    © ${new Date().getFullYear()} Practice Edge · Delivered by Clarity Design Co · claritydesignco.com
  </div>

</div>`;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getScoreColor(score) {
  if (score >= 90) return "#10b981";
  if (score >= 75) return "#3b82f6";
  if (score >= 60) return "#f59e0b";
  if (score >= 45) return "#f97316";
  return "#ef4444";
}

function getSeverityColor(severity) {
  switch (severity) {
    case "Critical":
      return "#dc2626";
    case "High":
      return "#f97316";
    case "Medium":
      return "#f59e0b";
    default:
      return "#6b7280";
  }
}
