/**
 * API Endpoint: Create Payment Checkout
 * URL: /api/create-payment
 * Method: POST
 * Body: { auditId: string, userEmail: string }
 *
 * Creates a Lemon Squeezy checkout session for purchasing the full PDF audit
 */

import axios from "axios";
import { getAudit } from "./utils/kv.js";
import {
  ApiError,
  ErrorTypes,
  handleError,
  validateRequired,
  logRequest,
} from "./utils/errors.js";

const APP_URL = process.env.VITE_APP_URL || "http://localhost:5173";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const LEMON_SQUEEZY_API_KEY = process.env.LEMON_SQUEEZY_API_KEY;
  const LEMON_SQUEEZY_STORE_ID = process.env.LEMON_SQUEEZY_STORE_ID;
  const LEMON_SQUEEZY_VARIANT_ID_STAGE2 =
    process.env.LEMON_SQUEEZY_VARIANT_ID_STAGE2;
  const LEMON_SQUEEZY_VARIANT_ID_STAGE3 =
    process.env.LEMON_SQUEEZY_VARIANT_ID_STAGE3;

  try {
    const { auditId, userEmail, stage = 2, referralCredits = 0 } = req.body;

    console.log("🔍 ENV CHECK:", {
      hasKey: !!LEMON_SQUEEZY_API_KEY,
      hasStore: !!LEMON_SQUEEZY_STORE_ID,
      hasVariantStage2: !!LEMON_SQUEEZY_VARIANT_ID_STAGE2,
      hasVariantStage3: !!LEMON_SQUEEZY_VARIANT_ID_STAGE3,
      STAGE2_RAW: process.env.LEMON_SQUEEZY_VARIANT_ID_STAGE2,
      STAGE3_RAW: process.env.LEMON_SQUEEZY_VARIANT_ID_STAGE3,
    });
    // Validate environment variables
    if (
      !LEMON_SQUEEZY_API_KEY ||
      !LEMON_SQUEEZY_STORE_ID ||
      !LEMON_SQUEEZY_VARIANT_ID_STAGE2 ||
      !LEMON_SQUEEZY_VARIANT_ID_STAGE3
    ) {
      console.error("Missing Lemon Squeezy env vars:", {
        hasKey: !!LEMON_SQUEEZY_API_KEY,
        hasStore: !!LEMON_SQUEEZY_STORE_ID,
        hasVariantStage2: !!LEMON_SQUEEZY_VARIANT_ID_STAGE2,
        hasVariantStage3: !!LEMON_SQUEEZY_VARIANT_ID_STAGE3,
      });
      throw new ApiError("Payment configuration error", 500, "CONFIG_ERROR");
    }
    console.log("STAGE2:", process.env.LEMON_SQUEEZY_VARIANT_ID_STAGE2);
    console.log("STAGE3:", process.env.LEMON_SQUEEZY_VARIANT_ID_STAGE3);
    logRequest("create-payment", {
      auditId,
      userEmail,
      stage,
      referralCredits,
    });

    validateRequired(req.body, ["auditId", "userEmail"]);

    const audit = await getAudit(auditId);
    if (!audit) {
      throw new ApiError(
        ErrorTypes.AUDIT_NOT_FOUND.message,
        ErrorTypes.AUDIT_NOT_FOUND.statusCode,
        ErrorTypes.AUDIT_NOT_FOUND.code,
      );
    }

    // Stage 2 — $14.99 full audit doc
    if (stage === 2) {
      if (audit.isPaidStage2) {
        return res.status(200).json({
          success: true,
          message: "Stage 2 already purchased",
          pdfUrl: audit.pdfStage2Url,
        });
      }

      const basePrice = 1499; // $14.99 in cents
      const creditDiscount = Math.min(referralCredits * 100, basePrice);
      const finalPrice = Math.max(basePrice - creditDiscount, 0);

      const checkoutUrl = await createLemonSqueezyCheckout({
        variantId: LEMON_SQUEEZY_VARIANT_ID_STAGE2,
        userEmail,
        auditId,
        stage: 2,
        price: finalPrice,
        discountAmount: creditDiscount,
        apiKey: LEMON_SQUEEZY_API_KEY,
        storeId: LEMON_SQUEEZY_STORE_ID,
      });

      return res.status(200).json({
        success: true,
        checkoutUrl,
        finalPrice: finalPrice / 100,
        discount: creditDiscount / 100,
        basePrice: basePrice / 100,
        stage: 2,
      });
    }

    // Stage 3 — $297 optimization delivery
    if (stage === 3) {
      if (audit.isPaidStage3) {
        return res.status(200).json({
          success: true,
          message: "Stage 3 already purchased",
          pdfUrl: audit.pdfStage3Url,
        });
      }

      const basePrice = 29700; // $297.00 in cents
      const creditDiscount = Math.min(referralCredits * 100, basePrice);
      const finalPrice = Math.max(basePrice - creditDiscount, 0);

      const checkoutUrl = await createLemonSqueezyCheckout({
        variantId: LEMON_SQUEEZY_VARIANT_ID_STAGE3,
        userEmail,
        auditId,
        stage: 3,
        price: finalPrice,
        discountAmount: creditDiscount,
        apiKey: LEMON_SQUEEZY_API_KEY,
        storeId: LEMON_SQUEEZY_STORE_ID,
      });

      return res.status(200).json({
        success: true,
        checkoutUrl,
        finalPrice: finalPrice / 100,
        discount: creditDiscount / 100,
        basePrice: basePrice / 100,
        stage: 3,
      });
    }

    throw new ApiError("Invalid stage. Must be 2 or 3.", 400, "INVALID_STAGE");
  } catch (error) {
    return handleError(res, error);
  }
}

/**
 * Create a Lemon Squeezy checkout session
 * @param {Object} params - Checkout parameters
 * @returns {Promise<string>} Checkout URL
 */
async function createLemonSqueezyCheckout({
  variantId,
  userEmail,
  auditId,
  stage,
  price,
  discountAmount,
  apiKey,
  storeId,
}) {
  try {
    const productNames = {
      2: "Practice Edge — Full Audit Report ($14.99)",
      3: "Practice Edge — Profile Optimization Delivery ($297)",
    };
    const productDescriptions = {
      2: "Full audit doc with scoring breakdown, market analysis, revenue opportunity, and optimization preview.",
      3: "Complete copy-paste ready optimized profile — headlines, About section rewrite, specialties, pricing language, implementation guide, and 30-day support.",
    };

    const response = await axios.post(
      "https://api.lemonsqueezy.com/v1/checkouts",
      {
        data: {
          type: "checkouts",
          attributes: {
            checkout_data: {
              email: userEmail,
              custom: {
                audit_id: auditId,
                stage: String(stage),
              },
            },
            product_options: {
              name: productNames[stage] || "Practice Edge Audit",
              description: productDescriptions[stage] || "",
              redirect_url: `${APP_URL}/results?id=${auditId}&payment=success&stage=${stage}`,
            },

            checkout_options: {
              button_color: "#10b981",
            },
            expires_at: null,
            preview: process.env.NODE_ENV === "development",
          },
          relationships: {
            store: {
              data: {
                type: "stores",
                id: storeId,
              },
            },
            variant: {
              data: {
                type: "variants",
                id: variantId,
              },
            },
          },
        },
      },
      {
        headers: {
          Accept: "application/vnd.api+json",
          "Content-Type": "application/vnd.api+json",
          Authorization: `Bearer ${apiKey}`,
        },
      },
    );

    const checkoutUrl = response.data.data.attributes.url;
    return checkoutUrl;
  } catch (error) {
    console.error(
      "Lemon Squeezy API error:",
      error.response?.data || error.message,
    );
    throw new ApiError(
      ErrorTypes.PAYMENT_FAILED.message,
      ErrorTypes.PAYMENT_FAILED.statusCode,
      ErrorTypes.PAYMENT_FAILED.code,
    );
  }
}

/**
 * Apply referral credits to a checkout
 * This reduces the price based on available credits
 * @param {number} basePrice - Base price in cents
 * @param {number} availableCredits - Available credits in dollars
 * @returns {Object} Price breakdown
 */
function applyReferralCredits(basePrice, availableCredits) {
  const creditValue = availableCredits * 100; // Convert to cents
  const discount = Math.min(creditValue, basePrice); // Can't discount more than price
  const finalPrice = Math.max(basePrice - discount, 0); // Can't go below $0

  return {
    basePrice: basePrice / 100,
    discountAmount: discount / 100,
    finalPrice: finalPrice / 100,
    creditsUsed: discount / 100,
    creditsRemaining: availableCredits - discount / 100,
  };
}
