import {
  useLocation,
  Link,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
// ─── Local Storage Helpers ────────────────────────────────────────────────────
const STORAGE_KEY = "practiceEdge_audit_history";

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveToHistory(record) {
  try {
    const history = loadHistory();
    const filtered = history.filter((r) => r.auditId !== record.auditId);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([record, ...filtered].slice(0, 10)),
    );
  } catch (e) {
    console.warn("localStorage error:", e);
  }
}

// ─── Score helpers ────────────────────────────────────────────────────────────
function scoreColor(score) {
  if (score >= 90)
    return { bg: "#d1fae5", text: "#065f46", bar: "#10b981", ring: "#10b981" };
  if (score >= 75)
    return { bg: "#dbeafe", text: "#1e40af", bar: "#3b82f6", ring: "#3b82f6" };
  if (score >= 60)
    return { bg: "#fef9c3", text: "#854d0e", bar: "#f59e0b", ring: "#f59e0b" };
  if (score >= 45)
    return { bg: "#ffedd5", text: "#9a3412", bar: "#f97316", ring: "#f97316" };
  return { bg: "#fee2e2", text: "#991b1b", bar: "#ef4444", ring: "#ef4444" };
}

function severityBadge(severity) {
  const map = {
    Critical: "bg-red-100 text-red-700 border border-red-200",
    High: "bg-orange-100 text-orange-700 border border-orange-200",
    Medium: "bg-yellow-100 text-yellow-700 border border-yellow-200",
  };
  return map[severity] || map.Medium;
}

function statusBadge(status) {
  const map = {
    Excellent: "bg-emerald-100 text-emerald-700",
    Good: "bg-blue-100 text-blue-700",
    "Needs Work": "bg-yellow-100 text-yellow-700",
    Critical: "bg-red-100 text-red-700",
  };
  return map[status] || "bg-gray-100 text-gray-600";
}

const SECTION_LABELS = {
  headline: "Headline",
  aboutMe: "About Me",
  specialties: "Specialties",
  clientFocus: "Client Focus",
  treatmentApproach: "Treatment Approach",
  credentials: "Credentials",
  photo: "Photo",
};

// ─── Loading / Streaming steps UI ─────────────────────────────────────────────
const STEP_ICONS = {
  validating: "🔍",
  scraping: "📡",
  analyzing: "🤖",
  saving: "💾",
};

function StreamingProgress({ steps, tokenCount }) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-8 w-full max-w-md">
        {/* Animated header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
            <span className="text-xl animate-pulse">⚡</span>
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              Analyzing Your Profile
            </h2>
            <p className="text-sm text-gray-500">
              AI is reading your profile right now…
            </p>
          </div>
        </div>

        {/* Steps */}
        <div className="space-y-3 mb-8">
          {["validating", "scraping", "analyzing", "saving"].map((step, i) => {
            const done =
              steps.indexOf(step) !== -1 && steps[steps.length - 1] !== step;
            const active = steps[steps.length - 1] === step;
            return (
              <div
                key={step}
                className={`flex items-center gap-3 p-3 rounded-xl transition-all duration-300 ${
                  active
                    ? "bg-emerald-50 border border-emerald-200"
                    : done
                      ? "bg-gray-50 opacity-60"
                      : "opacity-30"
                }`}
              >
                <span className="text-xl">{STEP_ICONS[step]}</span>
                <span
                  className={`text-sm font-medium capitalize ${active ? "text-emerald-700" : "text-gray-600"}`}
                >
                  {step === "scraping"
                    ? "Fetching your PT profile"
                    : step === "analyzing"
                      ? "Running AI analysis"
                      : step === "saving"
                        ? "Saving results"
                        : "Validating input"}
                </span>
                {active && (
                  <div className="ml-auto flex gap-1">
                    {[0, 1, 2].map((d) => (
                      <div
                        key={d}
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce"
                        style={{ animationDelay: `${d * 0.15}s` }}
                      />
                    ))}
                  </div>
                )}
                {done && (
                  <span className="ml-auto text-emerald-500 text-sm">✓</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Token stream counter */}
        {tokenCount > 0 && (
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 rounded-xl p-4 border border-emerald-100">
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">
                AI Writing
              </span>
              <span className="text-xs text-emerald-600 font-mono">
                {tokenCount} tokens
              </span>
            </div>
            <div className="h-1.5 bg-emerald-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 rounded-full transition-all duration-200"
                style={{ width: `${Math.min(100, (tokenCount / 600) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-emerald-600 mt-1.5">
              Results will appear instantly when complete
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Results Page ────────────────────────────────────────────────────────
function ResultsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const auditId = searchParams.get("id");
  const paymentSuccess = searchParams.get("payment") === "success";
  const paymentStage = parseInt(searchParams.get("stage")) || 2;

  // Stream state
  const [streamSteps, setStreamSteps] = useState([]);
  const [tokenCount, setTokenCount] = useState(0);
  const [streaming, setStreaming] = useState(false);
  const [markdownText, setMarkdownText] = useState("");

  // Stage 2 stream state
  const [stage2Text, setStage2Text] = useState("");
  const [stage2Streaming, setStage2Streaming] = useState(false);
  const [stage2Done, setStage2Done] = useState(false);

  // Stage 3 stream state
  const [stage3Text, setStage3Text] = useState("");
  const [stage3Streaming, setStage3Streaming] = useState(false);
  const [stage3Done, setStage3Done] = useState(false);

  // Data state
  const [auditData, setAuditData] = useState(null);
  const [fullAudit, setFullAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userEmail, setUserEmail] = useState(location.state?.userEmail || "");

  // Payment state
  const [isCreatingCheckout, setIsCreatingCheckout] = useState(false);
  const [paymentError, setPaymentError] = useState(null);

  // History state
  const [auditHistory, setAuditHistory] = useState([]);
  const [histExpanded, setHistExpanded] = useState({});

  const abortRef = useRef(null);
  const resolvedAuditIdRef = useRef(auditId || null);

  // ── Load history ─────────────────────────────────────────────────────────
  useEffect(() => {
    const h = loadHistory().filter((r) => r.auditId !== auditId);
    setAuditHistory(h);
  }, [auditId]);

  // ── Decide: stream new audit OR fetch existing ────────────────────────────
  useEffect(() => {
    const {
      profileUrl,
      userEmail: stateEmail,
      referralCode,
      shouldStream,
    } = location.state || {};

    if (stateEmail) setUserEmail(stateEmail);

    if (shouldStream && profileUrl && stateEmail) {
      startStream({ profileUrl, userEmail: stateEmail, referralCode });
    } else if (auditId) {
      fetchAudit(auditId);
    } else {
      setLoading(false);
    }

    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  // ── After payment redirect — poll for stage content ───────────────────────
  useEffect(() => {
    if (!paymentSuccess || !auditId) return;

    // Poll every 4 seconds until stage content is available (webhook runs async)
    const maxAttempts = 15;
    let attempts = 0;

    const poll = setInterval(async () => {
      attempts++;
      try {
        const res = await fetch(`/api/get-audit?id=${auditId}`);
        const json = await res.json();
        if (!res.ok || !json.data) return;

        const audit = json.data;

        if (paymentStage === 2 && audit.stage2Output) {
          setStage2Text(audit.stage2Output);
          setStage2Done(true);
          setFullAudit(audit);
          clearInterval(poll);
        }

        if (paymentStage === 3 && audit.stage3Output) {
          setStage3Text(audit.stage3Output);
          setStage3Done(true);
          setFullAudit(audit);
          clearInterval(poll);
        }
      } catch (_) {}

      if (attempts >= maxAttempts) clearInterval(poll);
    }, 4000);

    return () => clearInterval(poll);
  }, [paymentSuccess, auditId, paymentStage]);

  // ── SSE streaming ─────────────────────────────────────────────────────────
  async function startStream({ profileUrl, userEmail, referralCode }) {
    setStreaming(true);
    setLoading(true);
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/create-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileUrl, userEmail, referralCode }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const json = await response.json().catch(() => ({}));
        throw new Error(json.error?.message || "Request failed");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let rawTokens = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop(); // keep incomplete line

        let currentEvent = "";
        for (const line of lines) {
          if (line.startsWith("event: ")) {
            currentEvent = line.slice(7).trim();
          } else if (line.startsWith("data: ")) {
            const raw = line.slice(6).trim();
            if (!raw) continue;
            try {
              const payload = JSON.parse(raw);
              handleSSEPayload(currentEvent, payload, (t) => {
                rawTokens += t;
                setTokenCount((c) => c + 1);
              });
            } catch (_) {
              /* skip malformed */
            }
          }
        }
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message || "Stream failed. Please try again.");
      }
    } finally {
    }
  }

  function handleSSEPayload(event, payload, onToken) {
    switch (event) {
      case "status":
        setStreamSteps((prev) =>
          prev.includes(payload.step) ? prev : [...prev, payload.step],
        );
        break;

      case "token":
        onToken(payload.text);
        setMarkdownText((prev) => prev + payload.text);
        break;

      case "cached":
      case "done": {
        const { auditId: id, auditData: data, stage1Output } = payload;
        if (id) resolvedAuditIdRef.current = id;
        if (stage1Output) setMarkdownText(stage1Output);

        // Always treat Stage 1 as markdown-only
        setAuditData({
          overallScore: null,
          performanceLevel: null,
          isMarkdownOnly: true,
        });
        setFullAudit({
          id,
          auditData: data || null,
          isPaid: false,
          isPaidStage2: false,
          isPaidStage3: false,
          userEmail,
        });

        if (id) window.history.replaceState({}, "", `/results?id=${id}`);
        setStreaming(false);
        setLoading(false);
        break;
      }

      case "error":
        setError(payload.message || "Something went wrong.");
        setStreaming(false);
        setLoading(false);
        break;
    }
  }

  // ── Fetch existing audit ──────────────────────────────────────────────────
  async function fetchAudit(id) {
    try {
      setLoading(true);
      const { userEmail } = location.state || {};
      const emailParam = userEmail
        ? `&email=${encodeURIComponent(userEmail)}`
        : "";
      const res = await fetch(`/api/get-audit?id=${id}${emailParam}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to fetch");
      if (json.success && json.data) {
        setFullAudit(json.data);
        setAuditData(json.data.auditData);
        saveToHistory({
          auditId: json.data.id,
          overallScore: json.data.auditData?.overallScore,
          performanceLevel: json.data.auditData?.performanceLevel,
          savedAt: Date.now(),
          isPaid: json.data.isPaid,
          pdfUrl: json.data.pdfUrl || null,
          auditData: json.data.auditData,
        });
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  // ── Payment ───────────────────────────────────────────────────────────────
  async function handleUpgradeToPDF(id, email, stage = 2) {
    setIsCreatingCheckout(true);
    setPaymentError(null);
    try {
      const res = await fetch("/api/create-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auditId: id,
          userEmail: email || "",
          stage,
        }),
      });
      const data = await res.json();
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        setPaymentError(data.error || "Failed to create checkout.");
      }
    } catch {
      setPaymentError("Something went wrong. Please try again.");
    } finally {
      setIsCreatingCheckout(false);
    }
  }

  // ── Render guards ─────────────────────────────────────────────────────────
  if (streaming || (loading && streamSteps.length > 0)) {
    return <StreamingProgress steps={streamSteps} tokenCount={tokenCount} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-14 w-14 border-b-2 border-emerald-600 mx-auto mb-4" />
          <p className="text-gray-600 font-medium">
            Loading your audit results…
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow border border-red-100 p-8 max-w-md w-full text-center">
          <div className="text-4xl mb-4">😔</div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            Something went wrong
          </h2>
          <p className="text-red-600 mb-6 text-sm">{error}</p>
          <Link
            to="/audit"
            className="bg-emerald-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-emerald-700 transition-colors inline-block"
          >
            Try Again
          </Link>
        </div>
      </div>
    );
  }

  if (!auditData && !markdownText) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">
            No Audit Found
          </h2>
          <p className="text-gray-600 mb-6">
            Submit a Psychology Today profile URL to get your free audit.
          </p>
          <Link
            to="/audit"
            className="bg-emerald-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-emerald-700 transition-colors inline-block"
          >
            Start Audit
          </Link>
        </div>
      </div>
    );
  }

  const colors = scoreColor(auditData.overallScore);

  // ── Full results render ───────────────────────────────────────────────────
  return (
    <div className="bg-gray-50 min-h-screen">
      {/* ── Hero / Score Banner ─────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 py-10 sm:px-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
            {/* Score circle */}
            <div
              className="w-24 h-24 rounded-full flex flex-col items-center justify-center text-white shadow-lg flex-shrink-0"
              style={{ backgroundColor: colors.ring }}
            >
              <span className="text-3xl font-extrabold leading-none">
                {auditData.overallScore}
              </span>
              <span className="text-xs opacity-80 font-medium">/100</span>
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 leading-tight">
                Psychology Today Profile Audit
              </h1>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span
                  className="inline-block px-3 py-1 rounded-full text-sm font-bold"
                  style={{ backgroundColor: colors.bg, color: colors.text }}
                >
                  {auditData.performanceLevel}
                </span>
                <span className="text-gray-500 text-sm">
                  Profile analysis complete
                </span>
              </div>
              {auditData.executiveSummary?.currentState && (
                <p className="mt-3 text-gray-600 text-sm max-w-xl leading-relaxed">
                  {auditData.executiveSummary.currentState}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8 sm:px-6 space-y-6">
        {/* ── Key Findings ─────────────────────────────────────────────────── */}
        {auditData.executiveSummary?.keyFindings?.length > 0 && (
          <Section title="📋 Key Findings">
            <ul className="space-y-2">
              {auditData.executiveSummary.keyFindings.map((f, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 text-gray-700 text-sm"
                >
                  <span className="text-emerald-500 mt-0.5 flex-shrink-0">
                    ✓
                  </span>
                  {f}
                </li>
              ))}
            </ul>
            {auditData.executiveSummary.potentialImpact && (
              <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                <p className="text-emerald-800 text-sm font-medium">
                  💰 {auditData.executiveSummary.potentialImpact}
                </p>
              </div>
            )}
          </Section>
        )}

        {/* ── Section Scores ────────────────────────────────────────────────── */}
        {auditData.sectionScores && (
          <Section title="📊 Section Scores">
            <div className="space-y-3">
              {Object.entries(auditData.sectionScores).map(([key, val]) => {
                const score = val?.score ?? 0;
                const c = scoreColor(score);
                return (
                  <div key={key} className="flex items-center gap-3">
                    <span className="text-sm text-gray-600 w-36 flex-shrink-0">
                      {SECTION_LABELS[key] || key}
                    </span>
                    <div className="flex-1 h-3 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{ width: `${score}%`, backgroundColor: c.bar }}
                      />
                    </div>
                    <span className="text-sm font-bold text-gray-700 w-10 text-right">
                      {score}
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge(val?.status)}`}
                    >
                      {val?.status}
                    </span>
                  </div>
                );
              })}
            </div>
          </Section>
        )}

        {/* ── Critical Issues ───────────────────────────────────────────────── */}
        {auditData.criticalIssues?.length > 0 && (
          <Section title="⚠️ Critical Issues">
            <div className="space-y-4">
              {auditData.criticalIssues.map((issue, i) => (
                <div
                  key={i}
                  className="bg-gray-50 rounded-xl border border-gray-200 p-4"
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <h4 className="font-semibold text-gray-900 text-sm">
                      {i + 1}. {issue.title}
                    </h4>
                    <span
                      className={`text-xs px-2 py-1 rounded-full font-bold flex-shrink-0 ${severityBadge(issue.severity)}`}
                    >
                      {issue.severity}
                    </span>
                  </div>
                  <ul className="space-y-1 text-sm">
                    <BulletRow label="Impact" value={issue.impact} />
                    {issue.currentExample && (
                      <BulletRow
                        label="Current"
                        value={issue.currentExample}
                        muted
                      />
                    )}
                    <BulletRow
                      label="Fix"
                      value={issue.recommendation}
                      color="emerald"
                    />
                    {issue.expectedOutcome && (
                      <BulletRow
                        label="Result"
                        value={issue.expectedOutcome}
                        color="blue"
                      />
                    )}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── Quick Wins ────────────────────────────────────────────────────── */}
        {auditData.quickWins?.length > 0 && (
          <Section title="⚡ Quick Wins">
            <div className="space-y-3">
              {auditData.quickWins.map((win, i) => (
                <div
                  key={i}
                  className="flex gap-3 p-4 bg-emerald-50 border border-emerald-100 rounded-xl"
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-emerald-900 mb-0.5">
                      {win.action}
                    </p>
                    {win.instructions && (
                      <p className="text-xs text-emerald-700 mb-1">
                        {win.instructions}
                      </p>
                    )}
                    <div className="flex gap-3 flex-wrap mt-1">
                      <Tag>⏱ {win.timeRequired}</Tag>
                      <Tag color="blue">Impact: {win.expectedImpact}</Tag>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── Revenue Opportunity ───────────────────────────────────────────── */}
        {auditData.revenueOpportunity && (
          <Section title="💰 Revenue Opportunity">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              {[
                {
                  label: "Current Inquiries",
                  value: auditData.revenueOpportunity.currentEstimate,
                },
                {
                  label: "Optimized Inquiries",
                  value: auditData.revenueOpportunity.optimizedEstimate,
                },
                {
                  label: "Monthly Potential",
                  value: auditData.revenueOpportunity.monthlyRevenuePotential,
                  highlight: true,
                },
                {
                  label: "Annual Potential",
                  value: auditData.revenueOpportunity.annualRevenuePotential,
                  highlight: true,
                },
              ].map((item, i) => (
                <div
                  key={i}
                  className={`rounded-xl p-4 border ${item.highlight ? "bg-emerald-50 border-emerald-200" : "bg-gray-50 border-gray-200"}`}
                >
                  <p className="text-xs text-gray-500 mb-1 font-medium uppercase tracking-wide">
                    {item.label}
                  </p>
                  <p
                    className={`text-base font-extrabold ${item.highlight ? "text-emerald-700" : "text-gray-800"}`}
                  >
                    {item.value || "—"}
                  </p>
                </div>
              ))}
            </div>
            {auditData.revenueOpportunity.breakdown && (
              <p className="text-sm text-gray-600 leading-relaxed">
                {auditData.revenueOpportunity.breakdown}
              </p>
            )}
          </Section>
        )}

        {/* ── Market Analysis ───────────────────────────────────────────────── */}
        {auditData.marketAnalysis && (
          <Section title="🗺️ Market Analysis">
            <div className="grid sm:grid-cols-3 gap-3 mb-4">
              <InfoPair
                label="Location"
                value={auditData.marketAnalysis.location}
              />
              <InfoPair
                label="Competition"
                value={auditData.marketAnalysis.localCompetition}
              />
              <InfoPair
                label="Session Rates"
                value={auditData.marketAnalysis.averageSessionRate}
              />
            </div>
            {auditData.marketAnalysis.demandIndicators?.length > 0 && (
              <BulletList
                title="Demand Indicators"
                items={auditData.marketAnalysis.demandIndicators}
              />
            )}
            {auditData.marketAnalysis.opportunities?.length > 0 && (
              <BulletList
                title="Opportunities"
                items={auditData.marketAnalysis.opportunities}
                color="emerald"
              />
            )}
          </Section>
        )}

        {/* ── Optimization Preview ──────────────────────────────────────────── */}
        {auditData.optimizationPreview && (
          <Section title="✏️ Optimization Preview">
            {[
              {
                label: "Headline",
                data: auditData.optimizationPreview.headline,
              },
              {
                label: "About Me Opening",
                data: auditData.optimizationPreview.aboutMeOpening,
              },
            ].map(
              ({ label, data }) =>
                data && (
                  <div key={label} className="mb-4 last:mb-0">
                    <h4 className="text-sm font-bold text-gray-700 mb-2">
                      {label}
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="bg-red-50 border border-red-100 rounded-xl p-3">
                        <p className="text-xs font-bold text-red-500 uppercase mb-1">
                          Before
                        </p>
                        <p className="text-sm text-gray-700 italic">
                          {data.before || "—"}
                        </p>
                      </div>
                      <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                        <p className="text-xs font-bold text-emerald-600 uppercase mb-1">
                          After
                        </p>
                        <p className="text-sm text-gray-800 font-medium">
                          {data.after || "—"}
                        </p>
                      </div>
                    </div>
                    {data.reasoning && (
                      <p className="mt-2 text-xs text-gray-500 italic">
                        {data.reasoning}
                      </p>
                    )}
                  </div>
                ),
            )}
          </Section>
        )}

        {/* ── 30-Day Roadmap ────────────────────────────────────────────────── */}
        {auditData.implementationRoadmap && (
          <Section title="🗓️ 30-Day Implementation Roadmap">
            <div className="grid sm:grid-cols-2 gap-4">
              {Object.entries(auditData.implementationRoadmap).map(
                ([week, data]) => (
                  <div
                    key={week}
                    className="bg-gray-50 border border-gray-200 rounded-xl p-4"
                  >
                    <div className="flex justify-between items-center mb-2">
                      <h4 className="text-sm font-bold text-gray-800 capitalize">
                        {week.replace("week", "Week ")} — {data.focus}
                      </h4>
                      <span className="text-xs text-gray-500 bg-gray-200 px-2 py-0.5 rounded-full">
                        {data.estimatedTime}
                      </span>
                    </div>
                    <ul className="space-y-1">
                      {data.tasks?.map((task, ti) => (
                        <li
                          key={ti}
                          className="flex items-start gap-2 text-xs text-gray-600"
                        >
                          <span className="text-gray-400 flex-shrink-0">□</span>
                          {task}
                        </li>
                      ))}
                    </ul>
                  </div>
                ),
              )}
            </div>
          </Section>
        )}
        {/* ── Stage 1 Markdown Audit Output ──────────────────────────────────── */}
        {markdownText && (
          <Section title="📋 Your Free Audit Results">
            <div className="prose prose-sm max-w-none text-gray-700">
              <ReactMarkdown>{markdownText}</ReactMarkdown>
            </div>
            <div className="mt-4 flex gap-3">
              <button
                onClick={() => navigator.clipboard.writeText(markdownText)}
                className="text-sm bg-gray-100 text-gray-600 px-4 py-2 rounded-lg hover:bg-gray-200 transition-colors"
              >
                📋 Copy Audit
              </button>
            </div>
          </Section>
        )}

        {/* ── Stage 2 CTA — $14.99 Full Audit Doc ──────────────────────────── */}
        {fullAudit &&
          !fullAudit.isPaidStage2 &&
          !stage2Done &&
          markdownText && (
            <div className="bg-gradient-to-br from-emerald-600 to-teal-700 rounded-2xl p-8 text-center text-white shadow-lg">
              <div className="inline-block bg-white/10 text-emerald-100 text-xs font-bold px-3 py-1 rounded-full mb-4 uppercase tracking-widest">
                Full Audit Report
              </div>
              <h2 className="text-2xl font-extrabold mb-3">
                Get the Complete Audit Doc
              </h2>
              <p className="text-emerald-100 mb-5 text-sm max-w-md mx-auto leading-relaxed">
                Full scoring breakdown, market analysis, revenue projections,
                competitive analysis, and an optimization preview — everything
                holding your profile back and exactly what to do about it.
              </p>
              <ul className="text-sm text-emerald-100 mb-6 space-y-1.5 text-left max-w-xs mx-auto">
                {[
                  "Section-by-section scoring breakdown",
                  "Target audience + market opportunity",
                  "Competitive analysis with local therapists",
                  "Revenue impact projections",
                  "Headline + About Me optimization preview",
                  "30-day implementation roadmap",
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-emerald-300 mt-0.5">✓</span>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="text-5xl font-extrabold mb-2">$14.99</div>
              <p className="text-emerald-200 text-xs mb-6">
                One-time payment · PDF delivered instantly
              </p>
              {paymentError && (
                <p className="text-red-200 text-sm mb-3">{paymentError}</p>
              )}
              <button
                onClick={() =>
                  handleUpgradeToPDF(
                    resolvedAuditIdRef.current || fullAudit?.id || auditId,
                    userEmail,
                    2,
                  )
                }
                disabled={isCreatingCheckout}
                className="bg-white text-emerald-700 px-10 py-3.5 rounded-xl text-base font-extrabold hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg"
              >
                {isCreatingCheckout
                  ? "Creating Checkout…"
                  : "Get Full Audit Report →"}
              </button>
              <p className="text-xs text-emerald-300 mt-3">
                Secure payment via Lemon Squeezy
              </p>
            </div>
          )}

        {/* ── Stage 2 — Polling / Generating notice ─────────────────────────── */}
        {paymentSuccess && paymentStage === 2 && !stage2Done && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center">
            <div className="flex items-center justify-center gap-3 mb-3">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-emerald-600" />
              <p className="text-emerald-800 font-semibold">
                Payment confirmed! Generating your Full Audit Report…
              </p>
            </div>
            <p className="text-emerald-600 text-sm">
              This takes 30–60 seconds. Stay on this page — it will appear
              automatically.
            </p>
          </div>
        )}

        {/* ── Stage 2 Output ─────────────────────────────────────────────────── */}
        {(stage2Text || fullAudit?.stage2Output) && (
          <>
            <Section title="📄 Full Audit Report">
              <div className="prose prose-sm max-w-none text-gray-700">
                <ReactMarkdown>
                  {stage2Text || fullAudit?.stage2Output}
                </ReactMarkdown>
              </div>
              <div className="mt-4 flex gap-3 flex-wrap">
                <button
                  onClick={() =>
                    navigator.clipboard.writeText(
                      stage2Text || fullAudit?.stage2Output,
                    )
                  }
                  className="text-sm bg-gray-100 text-gray-600 px-4 py-2 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  📋 Copy Report
                </button>
                {fullAudit?.pdfStage2Url && (
                  <a
                    href={fullAudit.pdfStage2Url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition-colors font-semibold"
                  >
                    📄 Download PDF
                  </a>
                )}
              </div>
            </Section>

            {/* ── Stage 3 CTA — $297 Optimization Delivery ───────────────────── */}
            {!fullAudit?.isPaidStage3 && !stage3Done && (
              <div className="bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-8 text-center text-white shadow-lg">
                <div className="inline-block bg-white/10 text-gray-300 text-xs font-bold px-3 py-1 rounded-full mb-4 uppercase tracking-widest">
                  Profile Optimization Delivery
                </div>
                <h2 className="text-2xl font-extrabold mb-3">
                  Get Your Copy-Paste Ready Optimized Profile
                </h2>
                <p className="text-gray-300 mb-5 text-sm max-w-md mx-auto leading-relaxed">
                  Everything written for you — 3 headline options, full About
                  section rewrite, focused specialties list, pricing language,
                  and a 30-day implementation guide. Zero placeholders. Every
                  word tailored to your niche.
                </p>
                <ul className="text-sm text-gray-300 mb-6 space-y-1.5 text-left max-w-xs mx-auto">
                  {[
                    "3 optimized headlines (copy-paste ready)",
                    "Full About section rewrite (300-400 words)",
                    "Focused specialties list + removal list",
                    "Pricing and insurance language",
                    "SEO keyword strategy",
                    "Implementation guide with checkboxes",
                    "30-day support included",
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-emerald-400 mt-0.5">✓</span>
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="text-5xl font-extrabold mb-2">$297</div>
                <p className="text-gray-400 text-xs mb-6">
                  Pays for itself the moment one new client books
                </p>
                {paymentError && (
                  <p className="text-red-400 text-sm mb-3">{paymentError}</p>
                )}
                <button
                  onClick={() =>
                    handleUpgradeToPDF(fullAudit?.id || auditId, userEmail, 3)
                  }
                  disabled={isCreatingCheckout}
                  className="bg-emerald-500 text-white px-10 py-3.5 rounded-xl text-base font-extrabold hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg"
                >
                  {isCreatingCheckout
                    ? "Creating Checkout…"
                    : "Get Optimization Delivery →"}
                </button>
                <p className="text-xs text-gray-500 mt-3">
                  Secure payment via Lemon Squeezy
                </p>
              </div>
            )}
          </>
        )}

        {/* ── Stage 3 — Polling / Generating notice ─────────────────────────── */}
        {paymentSuccess && paymentStage === 3 && !stage3Done && (
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 text-center">
            <div className="flex items-center justify-center gap-3 mb-3">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-gray-600" />
              <p className="text-gray-800 font-semibold">
                Payment confirmed! Generating your Optimization Delivery…
              </p>
            </div>
            <p className="text-gray-500 text-sm">
              This takes 60–90 seconds. Stay on this page — it will appear
              automatically.
            </p>
          </div>
        )}

        {/* ── Stage 3 Output ─────────────────────────────────────────────────── */}
        {(stage3Text || fullAudit?.stage3Output) && (
          <Section title="🚀 Your Profile Optimization Delivery">
            <div className="prose prose-sm max-w-none text-gray-700">
              <ReactMarkdown>
                {stage3Text || fullAudit?.stage3Output}
              </ReactMarkdown>
            </div>
            <div className="mt-4 flex gap-3 flex-wrap">
              <button
                onClick={() =>
                  navigator.clipboard.writeText(
                    stage3Text || fullAudit?.stage3Output,
                  )
                }
                className="text-sm bg-gray-100 text-gray-600 px-4 py-2 rounded-lg hover:bg-gray-200 transition-colors"
              >
                📋 Copy Delivery
              </button>
              {fullAudit?.pdfStage3Url && (
                <a
                  href={fullAudit.pdfStage3Url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors font-semibold"
                >
                  📄 Download PDF
                </a>
              )}
            </div>
          </Section>
        )}

        {/* ── Previous Audits ───────────────────────────────────────────────── */}
        {auditHistory.length > 0 && (
          <div className="mt-2">
            <div className="flex items-center gap-2 mb-4">
              <h2 className="text-xl font-bold text-gray-900">
                📂 Previous Audits
              </h2>
              <span className="bg-gray-200 text-gray-600 text-xs px-2 py-0.5 rounded-full">
                {auditHistory.length}
              </span>
            </div>
            <div className="space-y-3">
              {auditHistory.map((record) => {
                const c = scoreColor(record.overallScore || 0);
                const expanded = histExpanded[record.auditId];
                return (
                  <div
                    key={record.auditId}
                    className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden"
                  >
                    <div className="flex items-center gap-4 p-4">
                      <div
                        className="w-12 h-12 rounded-full flex flex-col items-center justify-center text-white font-bold flex-shrink-0"
                        style={{ backgroundColor: c.ring }}
                      >
                        <span className="text-base leading-none">
                          {record.overallScore}
                        </span>
                        <span className="text-[9px] opacity-70">/100</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-900">
                          {record.performanceLevel}
                        </p>
                        <p className="text-xs text-gray-400 truncate">
                          {new Date(record.savedAt).toLocaleDateString(
                            "en-US",
                            { month: "short", day: "numeric", year: "numeric" },
                          )}
                        </p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        <Link
                          to={`/results?id=${record.auditId}`}
                          className="text-xs bg-gray-100 text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-200 transition-colors"
                        >
                          View
                        </Link>
                        {record.isPaid && record.pdfUrl ? (
                          <a
                            href={record.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs bg-emerald-100 text-emerald-700 px-3 py-1.5 rounded-lg hover:bg-emerald-200 transition-colors"
                          >
                            📄 PDF
                          </a>
                        ) : (
                          <button
                            onClick={() =>
                              handleUpgradeToPDF(
                                record.auditId,
                                record.userEmail,
                              )
                            }
                            className="text-xs bg-emerald-600 text-white px-3 py-1.5 rounded-lg hover:bg-emerald-700 transition-colors"
                          >
                            Unlock PDF
                          </button>
                        )}
                        <button
                          onClick={() =>
                            setHistExpanded((p) => ({
                              ...p,
                              [record.auditId]: !p[record.auditId],
                            }))
                          }
                          className="text-xs bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors"
                        >
                          {expanded ? "▲" : "▼"}
                        </button>
                      </div>
                    </div>
                    {expanded && record.auditData && (
                      <div className="border-t border-gray-100 bg-gray-50 p-4">
                        {record.auditData.executiveSummary?.currentState && (
                          <p className="text-xs text-gray-600 mb-3">
                            {record.auditData.executiveSummary.currentState}
                          </p>
                        )}
                        {record.auditData.revenueOpportunity
                          ?.monthlyRevenuePotential && (
                          <p className="text-xs font-semibold text-emerald-700 mb-3">
                            💰 Monthly Potential:{" "}
                            {
                              record.auditData.revenueOpportunity
                                .monthlyRevenuePotential
                            }
                          </p>
                        )}
                        {record.auditData.criticalIssues?.[0] && (
                          <p className="text-xs text-red-600">
                            ⚠️ Top Issue:{" "}
                            {record.auditData.criticalIssues[0].title}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button
              onClick={() => {
                localStorage.removeItem(STORAGE_KEY);
                setAuditHistory([]);
              }}
              className="mt-4 text-xs text-gray-400 hover:text-red-500 underline transition-colors"
            >
              Clear history
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Small reusable components ────────────────────────────────────────────────
function Section({ title, children }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
        <h2 className="text-base font-bold text-gray-900">{title}</h2>
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

function BulletRow({ label, value, muted, color }) {
  const textColor =
    color === "emerald"
      ? "text-emerald-700"
      : color === "blue"
        ? "text-blue-700"
        : muted
          ? "text-gray-400 italic"
          : "text-gray-700";
  return (
    <li className="flex items-start gap-2">
      <span className="text-gray-400 flex-shrink-0 mt-0.5">·</span>
      <span>
        <span className="font-medium text-gray-500">{label}: </span>
        <span className={textColor}>{value}</span>
      </span>
    </li>
  );
}

function BulletList({ title, items, color }) {
  return (
    <div className="mt-3">
      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">
        {title}
      </p>
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li
            key={i}
            className={`flex items-start gap-2 text-sm ${color === "emerald" ? "text-emerald-700" : "text-gray-700"}`}
          >
            <span className="flex-shrink-0 mt-0.5">•</span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function InfoPair({ label, value }) {
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
      <p className="text-xs text-gray-500 uppercase tracking-wide font-medium mb-1">
        {label}
      </p>
      <p className="text-sm font-bold text-gray-800">{value || "—"}</p>
    </div>
  );
}

function Tag({ children, color }) {
  const cls =
    color === "blue"
      ? "bg-blue-100 text-blue-700"
      : "bg-emerald-100 text-emerald-700";
  return (
    <span
      className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${cls}`}
    >
      {children}
    </span>
  );
}

export default ResultsPage;
