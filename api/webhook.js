import crypto from "crypto";
import {
  getAudit,
  markAuditAsPaid,
  markStage2Paid,
  markStage3Paid,
  saveStage2Audit,
  saveStage3Audit,
} from "./utils/kv.js";
import {
  ApiError,
  ErrorTypes,
  handleError,
  logRequest,
} from "./utils/errors.js";
const WEBHOOK_SECRET = process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
const APP_URL = process.env.VITE_APP_URL || "http://localhost:5173";
export const config = {
  api: {
    bodyParser: false,
  },
};
export default async function handler(req, res) {
  await attachRawBody(req, res);
  // Only allow POST requests
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // Get signature from headers
    const signature = req.headers["x-signature"];
    if (!signature) {
      throw new ApiError(
        "Missing webhook signature",
        ErrorTypes.WEBHOOK_VERIFICATION_FAILED.statusCode,
        ErrorTypes.WEBHOOK_VERIFICATION_FAILED.code,
      );
    }

    // Verify webhook signature
    const rawBody = req.rawBody || JSON.stringify(req.body);
    const isValid = verifyWebhookSignature(rawBody, signature);

    if (!isValid) {
      throw new ApiError(
        ErrorTypes.WEBHOOK_VERIFICATION_FAILED.message,
        ErrorTypes.WEBHOOK_VERIFICATION_FAILED.statusCode,
        ErrorTypes.WEBHOOK_VERIFICATION_FAILED.code,
      );
    }

    const event = req.body;
    const eventType = event.meta?.event_name;

    logRequest("webhook", { eventType, orderId: event.data?.id });

    // Handle different event types
    switch (eventType) {
      case "order_created":
      case "subscription_payment_success":
        await handlePaymentSuccess(event);
        break;

      case "subscription_payment_failed":
        await handlePaymentFailed(event);
        break;

      default:
        console.log("Unhandled webhook event:", eventType);
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Verify Lemon Squeezy webhook signature
 * @param {string} rawBody - Raw request body
 * @param {string} signature - Signature from header
 * @returns {boolean} True if valid
 */
function verifyWebhookSignature(rawBody, signature) {
  const hmac = crypto.createHmac("sha256", WEBHOOK_SECRET);
  hmac.update(rawBody);
  const digest = hmac.digest("hex");

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(digest));
}

/**
 * Handle successful payment
 * @param {Object} event - Webhook event data
 */
async function handlePaymentSuccess(event) {
  const orderData = event.data.attributes;

  const customData =
    event.meta?.custom_data ||
    orderData.first_order_item?.product_custom_data ||
    {};

  const auditId = customData.audit_id;
  const stage = parseInt(customData.stage) || 2;
  const userEmail = orderData.user_email;

  console.log(
    "Payment success - auditId:",
    auditId,
    "stage:",
    stage,
    "email:",
    userEmail,
  );

  if (!auditId) {
    console.error("No audit ID in webhook data");
    return;
  }

  logRequest("payment-success", { auditId, userEmail, stage });

  const audit = await getAudit(auditId);
  if (!audit) {
    console.error("Audit not found for payment:", auditId);
    return;
  }

  // ── Stage 2 — $14.99 Full Audit Doc ──────────────────────────────────────
  if (stage === 2) {
    // Generate Stage 2 audit content via Claude
    let stage2Text = "";
    try {
      const { generateStage2Stream } = await import("./utils/claude.js");
      const stream = await generateStage2Stream(
        audit.profileText,
        audit.therapistName,
        audit.sessionRate,
        audit.stage1Score,
      );
      for await (const chunk of stream) {
        if (
          chunk.type === "content_block_delta" &&
          chunk.delta?.type === "text_delta"
        ) {
          stage2Text += chunk.delta.text;
        }
      }
      await saveStage2Audit(auditId, stage2Text);
      console.log("✅ Stage 2 content generated and saved");
    } catch (err) {
      console.error("Stage 2 generation failed:", err);
    }

    // Generate PDF from Stage 2 content
    let pdfUrl = null;
    try {
      pdfUrl = await generatePDF(audit, stage2Text, stage);
      console.log("✅ Stage 2 PDF generated:", pdfUrl);
    } catch (pdfError) {
      console.error("Stage 2 PDF generation failed:", pdfError);
    }

    // Mark Stage 2 as paid
    await markStage2Paid(auditId, pdfUrl);

    // Send confirmation email
    try {
      const { sendPaymentConfirmationEmail } = await import("./utils/email.js");
      await sendPaymentConfirmationEmail(
        userEmail,
        stage2Text,
        auditId,
        pdfUrl,
        stage,
      );
      console.log("✅ Stage 2 confirmation email sent to:", userEmail);
    } catch (emailError) {
      console.error("Stage 2 confirmation email failed:", emailError);
    }

    logRequest("stage2-payment-processed", { auditId, pdfGenerated: !!pdfUrl });
    return;
  }

  // ── Stage 3 — $297 Optimization Delivery ─────────────────────────────────
  if (stage === 3) {
    // Generate Stage 3 audit content via Claude
    let stage3Text = "";
    try {
      const { generateStage3Stream } = await import("./utils/claude.js");
      const stream = await generateStage3Stream(
        audit.profileText,
        audit.therapistName,
        audit.sessionRate,
        audit.stage1Score,
      );
      for await (const chunk of stream) {
        if (
          chunk.type === "content_block_delta" &&
          chunk.delta?.type === "text_delta"
        ) {
          stage3Text += chunk.delta.text;
        }
      }
      await saveStage3Audit(auditId, stage3Text);
      console.log("✅ Stage 3 content generated and saved");
    } catch (err) {
      console.error("Stage 3 generation failed:", err);
    }

    // Generate PDF from Stage 3 content
    let pdfUrl = null;
    try {
      pdfUrl = await generatePDF(audit, stage3Text, stage);
      console.log("✅ Stage 3 PDF generated:", pdfUrl);
    } catch (pdfError) {
      console.error("Stage 3 PDF generation failed:", pdfError);
    }

    // Mark Stage 3 as paid
    await markStage3Paid(auditId, pdfUrl);

    // Send confirmation email
    try {
      const { sendPaymentConfirmationEmail } = await import("./utils/email.js");
      await sendPaymentConfirmationEmail(
        userEmail,
        stage3Text,
        auditId,
        pdfUrl,
        stage,
      );
      console.log("✅ Stage 3 confirmation email sent to:", userEmail);
    } catch (emailError) {
      console.error("Stage 3 confirmation email failed:", emailError);
    }

    logRequest("stage3-payment-processed", { auditId, pdfGenerated: !!pdfUrl });
    return;
  }

  console.error("Unknown stage in webhook:", stage);
}

/**
 * Handle failed payment
 * @param {Object} event - Webhook event data
 */
async function handlePaymentFailed(event) {
  const orderData = event.data.attributes;
  const userEmail = orderData.user_email;
  [];
  logRequest("payment-failed", { userEmail });

  // Send payment failed email
  await sendPaymentFailedEmail(userEmail);
}

/**
 * Generate PDF for audit
 * @param {Object} audit - The audit data
 * @returns {Promise<string>} PDF URL
 */
async function generatePDF(audit, markdownContent, stage) {
  try {
    const apiUrl = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.VITE_API_URL || "http://localhost:3000";

    const response = await fetch(`${apiUrl}/api/generate-pdf`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        auditId: audit.id,
        markdownContent,
        stage,
        therapistName: audit.therapistName,
        score: audit.stage1Score,
      }),
    });

    const data = await response.json();
    if (!data.success) {
      throw new Error(data.error || "PDF generation failed");
    }
    return data.pdfUrl;
  } catch (error) {
    console.error("PDF generation error:", error);
    throw new Error("Failed to generate PDF");
  }
}

/**
 * Send payment confirmation email
 * @param {Object} params - Email parameters
 */
async function sendPaymentFailedEmail(email) {
  try {
    const { sendAuditEmail } = await import("./utils/email.js");
    console.log("Payment failed for:", email);
    // Optionally notify user via email here
  } catch (error) {
    console.error("Failed to handle payment failure:", error);
  }
}

/**
 * Send payment failed email
 * @param {string} email - User email
 */
async function sendPaymentFailedEmail(email) {
  try {
    await fetch(`${process.env.VITE_API_URL}/send-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: email,
        template: "payment-failed",
        data: {},
      }),
    });

    console.log("Payment failed email sent:", email);
  } catch (error) {
    console.error("Failed to send payment failed email:", error);
  }
}
