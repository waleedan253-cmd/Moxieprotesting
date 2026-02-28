/**
 * Raw Body Middleware
 * Captures raw request body for webhook signature verification
 */
export function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

export async function attachRawBody(req, res, next) {
  if (req.method === "POST") {
    try {
      const raw = await getRawBody(req);
      req.rawBody = raw;
      req.body = JSON.parse(raw || "{}");
    } catch (e) {
      req.rawBody = "";
      req.body = {};
    }
  }
  if (next) next();
}
