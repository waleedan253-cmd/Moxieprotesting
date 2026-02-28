import { generateStage3Stream } from "./utils/claude.js";
import { getAudit, saveStage3Audit } from "./utils/kv.js";

function sendSSE(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const { auditId, userEmail } = req.body;
  const audit = await getAudit(auditId);

  // Verify payment
  if (!audit.isPaid) {
    sendSSE(res, "error", { message: "Payment required" });
    return res.end();
  }

  const stream = await generateStage3Stream(
    audit.profileText,
    audit.therapistName,
    audit.sessionRate,
    audit.stage1Score, // pulled from DB — never re-scored
  );

  let fullText = "";
  for await (const chunk of stream) {
    if (
      chunk.type === "content_block_delta" &&
      chunk.delta?.type === "text_delta"
    ) {
      fullText += chunk.delta.text;
      sendSSE(res, "token", { text: chunk.delta.text });
    }
  }

  await saveStage3Audit(auditId, fullText);
  sendSSE(res, "done", { auditId });
  res.end();
}
