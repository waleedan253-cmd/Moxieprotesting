/**
 * TEST ONLY — Simulate payment webhook for Stage 2 and Stage 3
 * URL: /api/test-payment
 * Method: POST
 * Body: { auditId, stage, userEmail }
 *
 * DELETE THIS FILE BEFORE GOING TO PRODUCTION
 */

import {
  getAudit,
  markStage2Paid,
  markStage3Paid,
  saveStage2Audit,
  saveStage3Audit,
} from "./utils/kv.js";
import { generateStage2Stream, generateStage3Stream } from "./utils/claude.js";

export default async function handler(req, res) {
  // Block in production
  if (process.env.VERCEL && process.env.NODE_ENV === "production") {
    return res.status(404).json({ error: "Not found" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { auditId, stage = 2, userEmail } = req.body;

  if (!auditId) {
    return res.status(400).json({ error: "auditId is required" });
  }

  const audit = await getAudit(auditId);
  if (!audit) {
    return res.status(404).json({ error: "Audit not found" });
  }

  console.log(`🧪 TEST PAYMENT — Stage ${stage} for audit ${auditId}`);

  // ── Stage 2 ────────────────────────────────────────────────────────────────
  if (stage === 2) {
    let stage2Text = "";
    try {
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
      await markStage2Paid(auditId, null); // no PDF in test mode
      console.log("✅ TEST Stage 2 content saved");
      return res.status(200).json({
        success: true,
        stage: 2,
        message: "Stage 2 generated successfully",
        preview: stage2Text.substring(0, 200) + "...",
      });
    } catch (err) {
      console.error("TEST Stage 2 error:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  // ── Stage 3 ────────────────────────────────────────────────────────────────
  if (stage === 3) {
    let stage3Text = "";
    try {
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
      await markStage3Paid(auditId, null); // no PDF in test mode
      console.log("✅ TEST Stage 3 content saved");
      return res.status(200).json({
        success: true,
        stage: 3,
        message: "Stage 3 generated successfully",
        preview: stage3Text.substring(0, 200) + "...",
      });
    } catch (err) {
      console.error("TEST Stage 3 error:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(400).json({ error: "Invalid stage. Use 2 or 3." });
}
