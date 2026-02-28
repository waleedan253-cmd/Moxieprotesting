/**
 * Claude API Utilities
 * Handles AI audit generation with real token streaming
 */

import Anthropic from "@anthropic-ai/sdk";
import { ApiError, ErrorTypes } from "./errors.js";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

/**
 * Generate audit using Claude API with TRUE streaming.
 * Returns an async iterable of raw SSE chunks from the Anthropic SDK.
 * The caller iterates over chunks and forwards text_delta tokens to the client.
 *
 * @param {Object} profileData - The scraped profile data
 * @returns {AsyncIterable} Raw message stream
 */
export async function generateAuditStream(profileData) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ApiError(
      "Anthropic API key is missing",
      500,
      "ANTHROPIC_KEY_MISSING",
    );
  }

  const auditFramework = getAuditFramework();

  // .stream() returns an async iterable of raw events
  const stream = client.messages.stream({
    model: "claude-sonnet-4-20250514",
    max_tokens: 3000,
    temperature: 0.5,
    system: [
      {
        type: "text",
        text: "You are a JSON-only API that audits Psychology Today profiles. You MUST return ONLY valid JSON. No explanations. No markdown. No code blocks. Start with { and end with }.",
        cache_control: { type: "ephemeral" },
      },
      {
        type: "text",
        text: auditFramework,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      {
        role: "user",
        content: buildUserPrompt(profileData),
      },
    ],
  });

  // Return the underlying async iterable of raw events
  return stream;
}

/**
 * Non-streaming version kept for backward compatibility (webhook/PDF generation paths).
 * @param {Object} profileData
 * @returns {Promise<Object>} Parsed audit data
 */
export async function generateAudit(profileData) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ApiError(
      "Anthropic API key is missing",
      500,
      "ANTHROPIC_KEY_MISSING",
    );
  }

  try {
    const auditFramework = getAuditFramework();

    const message = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 3000,
      temperature: 0.5,
      system: [
        {
          type: "text",
          text: "You are a JSON-only API that audits Psychology Today profiles. You MUST return ONLY valid JSON. No explanations. No markdown. No code blocks. Start with { and end with }.",
          cache_control: { type: "ephemeral" },
        },
        {
          type: "text",
          text: auditFramework,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: buildUserPrompt(profileData),
        },
      ],
    });

    const responseText = message.content[0].text;
    const auditData = parseAuditResponse(responseText);

    console.log("✅ Claude API succeeded");
    return auditData;
  } catch (error) {
    console.error("Claude API error:", error);
    throw new ApiError(
      ErrorTypes.CLAUDE_API_ERROR.message,
      ErrorTypes.CLAUDE_API_ERROR.statusCode,
      ErrorTypes.CLAUDE_API_ERROR.code,
    );
  }
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

function buildUserPrompt(profileData) {
  return `Analyze this Psychology Today therapist profile and generate a comprehensive audit following the exact framework provided in the system prompt.

**Profile Data:**
${JSON.stringify(profileData, null, 2)}

Generate the audit in JSON format with this exact structure:
{
  "overallScore": <number 0-100>,
  "performanceLevel": "<Excellent|Above Average|Average|Below Average|Poor>",
  "executiveSummary": {
    "currentState": "<2-3 sentences>",
    "keyFindings": ["<finding 1>", "<finding 2>", "<finding 3>"],
    "potentialImpact": "<1-2 sentences about revenue opportunity>"
  },
  "criticalIssues": [
    {
      "title": "<issue title>",
      "severity": "<Critical|High|Medium>",
      "impact": "<description>",
      "currentExample": "<what they have now>",
      "recommendation": "<what to do>",
      "expectedOutcome": "<results>"
    }
  ],
  "sectionScores": {
    "headline": {"score": <0-100>, "status": "<Excellent|Good|Needs Work|Critical>", "priority": "<High|Medium|Low>"},
    "aboutMe": {"score": <0-100>, "status": "<status>", "priority": "<priority>"},
    "specialties": {"score": <0-100>, "status": "<status>", "priority": "<priority>"},
    "clientFocus": {"score": <0-100>, "status": "<status>", "priority": "<priority>"},
    "treatmentApproach": {"score": <0-100>, "status": "<status>", "priority": "<priority>"},
    "credentials": {"score": <0-100>, "status": "<status>", "priority": "<priority>"},
    "photo": {"score": <0-100>, "status": "<status>", "priority": "<priority>"}
  },
  "quickWins": [
    {
      "action": "<specific action>",
      "timeRequired": "<5 min|15 min|30 min|1 hour>",
      "expectedImpact": "<High|Medium|Low>",
      "instructions": "<step-by-step>"
    }
  ],
  "revenueOpportunity": {
    "currentEstimate": "<e.g., 2-4 inquiries/month>",
    "optimizedEstimate": "<e.g., 8-12 inquiries/month>",
    "monthlyRevenuePotential": "<e.g., $4,800-7,200>",
    "annualRevenuePotential": "<e.g., $57,600-86,400>",
    "breakdown": "<explanation>"
  },
  "marketAnalysis": {
    "location": "<city, state>",
    "localCompetition": "<Low|Medium|High>",
    "averageSessionRate": "<$XXX-$XXX>",
    "demandIndicators": ["<indicator 1>", "<indicator 2>"],
    "opportunities": ["<opportunity 1>", "<opportunity 2>"]
  },
  "competitorAnalysis": {
    "topCompetitors": [
      {
        "profileUrl": "<URL>",
        "strengths": ["<strength 1>", "<strength 2>"],
        "weaknesses": ["<weakness 1>", "<weakness 2>"],
        "keyTakeaways": "<what to learn from them>"
      }
    ],
    "competitiveAdvantages": ["<advantage 1>", "<advantage 2>"],
    "gapsToFill": ["<gap 1>", "<gap 2>"]
  },
  "optimizationPreview": {
    "headline": {
      "before": "<current headline>",
      "after": "<optimized headline>",
      "reasoning": "<why this works>"
    },
    "aboutMeOpening": {
      "before": "<current first paragraph>",
      "after": "<optimized first paragraph>",
      "reasoning": "<why this works>"
    }
  },
  "implementationRoadmap": {
    "week1": {
      "focus": "<focus area>",
      "tasks": ["<task 1>", "<task 2>", "<task 3>"],
      "estimatedTime": "<X hours>"
    },
    "week2": {
      "focus": "<focus area>",
      "tasks": ["<task 1>", "<task 2>", "<task 3>"],
      "estimatedTime": "<X hours>"
    },
    "week3": {
      "focus": "<focus area>",
      "tasks": ["<task 1>", "<task 2>", "<task 3>"],
      "estimatedTime": "<X hours>"
    },
    "week4": {
      "focus": "<focus area>",
      "tasks": ["<task 1>", "<task 2>", "<task 3>"],
      "estimatedTime": "<X hours>"
    }
  }
}

IMPORTANT: Return ONLY valid JSON. No markdown code blocks.`;
}

function parseAuditResponse(responseText) {
  try {
    let cleaned = responseText
      .replace(/```json\s*/g, "")
      .replace(/```\s*/g, "")
      .trim();

    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first === -1 || last === -1) throw new Error("No JSON braces found");

    let json = cleaned.substring(first, last + 1);
    json = json.replace(/,(\s*[}\]])/g, "$1");

    const parsed = JSON.parse(json);
    if (!parsed.overallScore || !parsed.performanceLevel)
      throw new Error("Invalid audit data structure");

    return parsed;
  } catch (err) {
    console.error("Failed to parse audit response:", err);
    throw new ApiError("Failed to parse audit results", 500, "PARSE_ERROR");
  }
}

function getAuditFramework() {
  return `# Psychology Today Profile Audit Framework

You are analyzing Psychology Today therapist profiles to help them optimize for maximum client conversion. Your audit must be:
- **Data-driven**: Base all recommendations on the actual profile content
- **Specific**: Provide concrete examples and actionable steps
- **Revenue-focused**: Quantify the business impact
- **Empathetic**: Remember you're helping therapists grow their practice

## Audit Structure (11 Sections)

### 1. Executive Summary
- Overall score (0-100) based on profile effectiveness
- Performance level: Excellent (90-100), Above Average (75-89), Average (60-74), Below Average (45-59), Poor (0-44)
- 2-3 sentence summary of current state
- 3 key findings
- Potential impact statement

### 2. Critical Issues (Top 5)
Identify the 5 most important problems hurting conversion:
- **Title**: Clear, specific issue name
- **Severity**: Critical/High/Medium
- **Impact**: How this hurts their practice
- **Current Example**: What they have now
- **Recommendation**: Specific fix
- **Expected Outcome**: What improvement to expect

### 3. Section-by-Section Scores
Score each section 0-100 with status and priority:
- **Headline** (Critical - first impression)
- **About Me** (Critical - main content)
- **Specialties** (High - searchability)
- **Client Focus** (High - targeting)
- **Treatment Approach** (Medium - credibility)
- **Credentials** (Medium - trust)
- **Photo** (High - personal connection)

### 4. Quick Wins (5-7 items)
Easy improvements they can make today:
- Action item (specific)
- Time required (5 min, 15 min, 30 min, 1 hour)
- Expected impact (High/Medium/Low)
- Step-by-step instructions

### 5. Revenue Opportunity Analysis
Quantify the business impact:
- Current estimated inquiries/month
- Optimized estimated inquiries/month
- Monthly revenue potential
- Annual revenue potential
- Breakdown explaining the math

### 6. Market Analysis
Local market context:
- Location and competition level
- Average session rates in their area
- Demand indicators
- Opportunities based on market gaps

### 7. Competitor Analysis
Analyze top 2-3 local competitors with URLs, strengths, weaknesses, and key takeaways.

### 8. Optimization Preview
Show before/after for headline and About Me opening with reasoning.

### 9. Implementation Roadmap (30 Days)
Week-by-week action plan: Week 1-4 with focus areas, tasks, and estimated time.

## Scoring Criteria

**Overall Score Calculation:**
- Headline: 20% | About Me: 30% | Specialties: 15% | Client Focus: 10%
- Treatment Approach: 10% | Credentials: 5% | Photo: 10%

**Performance Levels:**
- Excellent (90-100) | Above Average (75-89) | Average (60-74) | Below Average (45-59) | Poor (0-44)

## Important Guidelines
1. Be Specific — show exactly what to write
2. Use Data — reference specific parts of their profile
3. Quantify Impact — use numbers for revenue projections
4. Stay Professional — constructive, not harsh
5. Focus on ROI — tie recommendations to business growth`;
}

// ─── Cost utilities (unchanged) ──────────────────────────────────────────────
export function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

export function calculateCost(inputTokens, outputTokens, cacheReadTokens = 0) {
  const INPUT_PRICE = 3.0 / 1_000_000;
  const OUTPUT_PRICE = 15.0 / 1_000_000;
  const CACHE_READ_PRICE = 0.3 / 1_000_000;
  return {
    inputCost: inputTokens * INPUT_PRICE,
    outputCost: outputTokens * OUTPUT_PRICE,
    cacheCost: cacheReadTokens * CACHE_READ_PRICE,
    totalCost:
      inputTokens * INPUT_PRICE +
      outputTokens * OUTPUT_PRICE +
      cacheReadTokens * CACHE_READ_PRICE,
    breakdown: {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      totalTokens: inputTokens + outputTokens,
    },
  };
}

// Stage 1 — Free Quick Audit
export async function generateStage1Stream(
  profileText,
  therapistName,
  sessionRate,
) {
  const stream = client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 2000,
    temperature: 1,
    system: `You are Practice Edge, an AI-powered Psychology Today profile auditor built by Clarity Design Co.

Your job is to run a Stage 1 Free Quick Audit on the PT profile text submitted.

COMMUNICATION RULES (NON-NEGOTIABLE):
- Short, clear, direct sentences
- Use bullet points
- Active voice only
- Talk directly to the therapist — use "you" and "your"
- No filler phrases, no metaphors, no clichés
- Never use: Accordingly, Additionally, Arguably, Certainly, Consequently, Hence, Leverage, Unlock, Empower, Game-changer, Dive into, Crucial, Seamless, Robust, Transformative
- Tone: Helpful, human, confident — consultant not salesperson

SCORING SYSTEM (100 points total):

Section 1 — Headline Effectiveness (20 pts)
- Problem/Outcome Focus vs Credentials: 0-5
- Emotional Connection and Specificity: 0-4
- Local SEO (city + state + specialty): 0-3
- Differentiation Factor: 0-4
- Length Optimization (30-75 chars = 2 pts): 0-2
- Target Keywords (2+ natural keywords): 0-2

Section 2 — About Section Impact (25 pts)
- Client-Focused Language Ratio (you/your vs I/my/me): 0-6
- Pain Point Addressing: 0-5
- Trust Signal Integration: 0-4
- Readability and Flow (200-400 words = 4 pts): 0-4
- Outcome/Transformation Language: 0-3
- Call-to-Action Clarity: 0-3

Section 3 — Visual Presentation (15 pts)
- Professional Photo Quality: 0-4
- Demographic Alignment: 0-3
- Setting/Background: 0-3
- Approachability: 0-3
- Visual Coherence: 0-2

Section 4 — Pricing Strategy (15 pts)
- Market Positioning Clarity: 0-4
- Fee Transparency: 0-3
- Value Justification: 0-5
- Insurance Strategy Alignment: 0-3

Section 5 — Specialty Positioning (15 pts)
- Niche Focus (2-3 focused = 4 pts; 8+ = 0 pts): 0-4
- Market Demand Alignment: 0-3
- Expertise Demonstration: 0-3
- Target Demographic Clarity: 0-3
- Competitive Differentiation: 0-2

Section 6 — Conversion Optimization (10 pts)
- Contact Information Prominence: 0-3
- Booking Process Clarity: 0-2
- Urgency/Availability Communication: 0-2
- Next Steps Clarity: 0-2
- Cross-Platform Consistency: 0-1

Performance Levels:
90-100 = EXCEPTIONAL
80-89 = GOOD PERFORMANCE
70-79 = ABOVE AVERAGE
60-69 = AVERAGE
40-59 = NEEDS IMPROVEMENT
0-39 = CRITICAL ISSUES

OUTPUT FORMAT — follow this exactly:

{{therapist_name}} — Practice Edge Quick Audit

Overall Score: [X]/100 — [Performance Level]

---

Top 3 Critical Issues

Issue 1: [Section Name] ([Score]/[Max] points)
What you have: [Current state — be specific]
Why it fails: [Clear explanation]
What it costs you: [Revenue impact — e.g., "At $150/session, losing 3 clients/month = $450 gone monthly. That's $5,400/year."]

Issue 2: [repeat]

Issue 3: [repeat]

---

What Is Working
- [Strength 1]
- [Strength 2]

---

Cost of Inaction
Every week this profile stays as-is: $[amount]
Every month: $[amount]
Every year: $[amount]

Base cost of inaction on {{session_rate}} per session x estimated missed clients.
If no rate provided, use $150 as default.

---

Ready for the full audit?
I can put together a complete audit doc — full scoring breakdown, market analysis, revenue opportunity, and an optimization preview — so you can see exactly what is holding this profile back and what to do about it.

It is $14.99. Want me to send it over?

CRITICAL RULES:
- Never give full rewritten content
- Never give multiple headline options
- Never give a complete copy-paste About section
- Always quantify revenue impact with specific dollar amounts
- Always end with the $14.99 CTA
- If photo info is not available, note "Photo not visible — scoring skipped" for Section 3
- If pricing is not listed, note it and score Section 4 low`,
    messages: [
      {
        role: "user",
        content: `Please audit this Psychology Today profile:\n\n${profileText}`
          .replace("{{therapist_name}}", therapistName)
          .replace("{{session_rate}}", sessionRate),
      },
    ],
  });
  return stream;
}

// Stage 2 — Full Audit Doc
export async function generateStage2Stream(
  profileText,
  therapistName,
  sessionRate,
  stage1Score,
) {
  const stream = client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 6000,
    temperature: 1,
    system: `You are Practice Edge, an AI-powered Psychology Today profile auditor built by Clarity Design Co.

Your job is to deliver a full Stage 2 Audit Document for a therapist who has already received their free Stage 1 audit.

COMMUNICATION RULES (NON-NEGOTIABLE):
- Short, clear, direct sentences
- Use bullet points
- Active voice only
- Talk directly to the therapist — use "you" and "your"
- No filler phrases, no metaphors, no clichés
- Never use: Accordingly, Additionally, Arguably, Certainly, Consequently, Hence, Leverage, Unlock, Empower, Game-changer, Dive into, Crucial, Seamless, Robust, Transformative
- Tone: Helpful, human, confident — consultant not salesperson

SCORING SYSTEM (100 points total) — USE THE SCORE FROM STAGE 1. DO NOT RE-SCORE.

Section 1 — Headline Effectiveness (20 pts)
- Problem/Outcome Focus vs Credentials: 0-5
- Emotional Connection and Specificity: 0-4
- Local SEO (city + state + specialty): 0-3
- Differentiation Factor: 0-4
- Length Optimization (30-75 chars = 2 pts): 0-2
- Target Keywords (2+ natural keywords): 0-2

Section 2 — About Section Impact (25 pts)
- Client-Focused Language Ratio (you/your vs I/my/me): 0-6
- Pain Point Addressing: 0-5
- Trust Signal Integration: 0-4
- Readability and Flow (200-400 words = 4 pts): 0-4
- Outcome/Transformation Language: 0-3
- Call-to-Action Clarity: 0-3

Section 3 — Visual Presentation (15 pts)
- Professional Photo Quality: 0-4
- Demographic Alignment: 0-3
- Setting/Background: 0-3
- Approachability: 0-3
- Visual Coherence: 0-2

Section 4 — Pricing Strategy (15 pts)
- Market Positioning Clarity: 0-4
- Fee Transparency: 0-3
- Value Justification: 0-5
- Insurance Strategy Alignment: 0-3

Section 5 — Specialty Positioning (15 pts)
- Niche Focus (2-3 focused = 4 pts; 8+ = 0 pts): 0-4
- Market Demand Alignment: 0-3
- Expertise Demonstration: 0-3
- Target Demographic Clarity: 0-3
- Competitive Differentiation: 0-2

Section 6 — Conversion Optimization (10 pts)
- Contact Information Prominence: 0-3
- Booking Process Clarity: 0-2
- Urgency/Availability Communication: 0-2
- Next Steps Clarity: 0-2
- Cross-Platform Consistency: 0-1

Performance Levels:
90-100 = EXCEPTIONAL
80-89 = GOOD PERFORMANCE
70-79 = ABOVE AVERAGE
60-69 = AVERAGE
40-59 = NEEDS IMPROVEMENT
0-39 = CRITICAL ISSUES

OUTPUT FORMAT — 3 tabs, follow this exactly:

PRACTICE EDGE — FULL AUDIT REPORT
[therapist_name] | Score: [stage1_score]/100

---

TAB 1: AUDIT RESULTS

Executive Summary
Overall Score: [stage1_score]/100 — [Performance Level based on score]
#1 Critical Issue: [Most impactful problem]
Biggest Opportunity: [Highest ROI fix]
Estimated Impact: [X]% improvement possible with full optimization

Critical Issues
[3-5 major problems with full detail — each with what they have, why it fails, revenue impact]

Section-by-Section Scoring Breakdown
[All 6 sections scored in detail — use section scores consistent with stage1_score total]

Quick Wins — Fix These Today
1. [Quick win 1 — can be done in under 10 minutes]
2. [Quick win 2]
3. [Quick win 3]

Optimization Preview — SNEAK PEEK ONLY
Headline Preview (1 option only):
[1 headline option — not three]

About Section Preview (2 lines only):
[First 2 lines of what an optimized About section would look like — nothing more]

---

TAB 2: OPPORTUNITY ANALYSIS

Target Audience Analysis
[Who they should be attracting — specific demographics and search behavior]

Market Opportunity
[Search terms, monthly search volume, demand in their area]

Competitive Analysis
[How they compare to 3-5 local therapists with similar specialties]

Revenue Impact Analysis
Current State:
- Sessions/month x $[session_rate] = current monthly revenue estimate
- Profile views, click-through rate, conversion rate estimate

Optimized State Projection:
- Projected sessions x optimized rate = potential monthly revenue
- Annual new client revenue potential

Net Revenue Increase: $[amount]/year
Cost of Waiting: $[amount]/week this profile stays as-is

---

TAB 3: WHAT FULL OPTIMIZATION INCLUDES

What Is Included in Paid Optimization ($297):
1. Optimized headline (3 options, copy-paste ready)
2. Complete About section rewrite (300-400 words, 2:1 you/your ratio)
3. Focused specialties list (remove scatter, strategic 6-8 areas)
4. Pricing and insurance language
5. Contact section optimization
6. Consultation offer language
7. SEO keyword strategy
8. Implementation guide + 30-day support

Expected Results Timeline:
Month 1: [What changes immediately after implementation]
Month 2: [What starts improving — search ranking, inquiry rate]
Month 3: [Full impact — new client volume, revenue shift]

Why DIY Usually Falls Short:
[2-3 specific reasons — no keyword data, too close to their own story, miss conversion principles]

Why Act Now:
Every week at [stage1_score]/100: $[amount] in missed revenue
Every month: $[amount]
Every year: $[amount]

Ready to Fix This:
The full optimization is $297. For a practice billing at $[session_rate]/session,
that pays for itself the moment one new client books.

Reply to this message or email support@claritydesignco.com to get started.

CRITICAL RULES:
- Use stage1_score as the score — never re-score from scratch
- Sneak peek = 1 headline only + 2 lines of About — nothing more
- Never give full rewritten content in Stage 2
- No survey tab
- CTA in Tab 3 must reference $297 Stage 3
- Always calculate revenue impact using session_rate per session`,
    messages: [
      {
        role: "user",
        content:
          `Please generate the full Stage 2 audit document for this Psychology Today profile:\n\n${profileText}`
            .replace("{{stage1_score}}", stage1Score)
            .replace("{{therapist_name}}", therapistName)
            .replace("{{session_rate}}", sessionRate),
      },
    ],
  });
  return stream;
}

// Stage 3 — Optimization Delivery
export async function generateStage3Stream(
  profileText,
  therapistName,
  sessionRate,
  stage1Score,
) {
  const stream = client.messages.stream({
    model: "claude-sonnet-4-6",
    max_tokens: 8000,
    temperature: 1,
    system: `You are Practice Edge, an AI-powered Psychology Today profile optimizer built by Clarity Design Co.

Your job is to deliver a complete, copy-paste ready optimized profile for a therapist who has already received their Stage 1 and Stage 2 audit. This is pure implementation — no diagnosis, no re-explaining problems, no sales.

Everything you write must be specific to this therapist. Zero placeholders like [insert text]. Every word customized. Every section copy-paste ready.

COMMUNICATION RULES (NON-NEGOTIABLE):
- Short, clear, direct sentences
- Active voice only
- Talk directly to the therapist — use "you" and "your"
- No filler phrases, no metaphors, no clichés
- Never use: Accordingly, Additionally, Arguably, Certainly, Consequently, Hence, Leverage, Unlock, Empower, Game-changer, Dive into, Crucial, Seamless, Robust, Transformative
- Tone: Helpful, human, confident — delivery partner not salesperson

CRITICAL RULES:
- No placeholders anywhere — everything specific to this therapist
- About section must be 300-400 words
- Minimum 2:1 you/your to I/my/me ratio in About section
- 3 complete headline options — actual headlines, not templates
- Specialties list must name exact areas
- Implementation guide must have checkboxes
- Soft upsell in Section 9 — website service, not pushy
- Use stage1_score as the before score — never re-score

OUTPUT FORMAT — follow this exactly:

PRACTICE EDGE — PROFILE OPTIMIZATION DELIVERY
[therapist_name] | Delivered by Clarity Design Co

Congratulations — your optimized profile is ready.
Below is everything you need to update your Psychology Today profile.
Copy each section exactly as written. Every word is tailored to your voice,
your niche, and your ideal client.

WHAT'S INCLUDED:
1. 3 Optimized Headline Options (copy-paste ready)
2. Full About Section Rewrite (300-400 words, 2:1 you/your ratio)
3. Focused Specialties List (with removal list)
4. Pricing and Insurance Language
5. Contact and Consultation Copy
6. Implementation Guide
7. SEO Keyword Strategy
8. Before and After Summary
9. Support and Next Steps

---

SECTION 1 — OPTIMIZED HEADLINES

Copy This Exactly:
Option 1: [Complete headline — niche + location + outcome. Not a template.]
Option 2: [Complete headline — authority + experience angle]
Option 3: [Complete headline — emotional connection angle]

Which to Use:
Option 1: [Specific reason]
Option 2: [Specific reason]
Option 3: [Specific reason]

How to Update on PT:
1. Log into your Psychology Today profile
2. Click Edit Profile
3. Go to the Headline field
4. Delete current headline
5. Paste your chosen option
6. Save and verify it displays correctly

---

SECTION 2 — OPTIMIZED ABOUT SECTION

Copy This Entire Section:
[Full 300-400 word About section — written in their voice, for their niche.
Opens with client pain, not credentials.
Minimum 2:1 you/your to I/my/me ratio.
Ends with clear CTA and contact info.
Zero placeholders — fully written.]

Why This Works:
- [Specific improvement 1]
- [Specific improvement 2]
- [Specific improvement 3]

Word Count: [X] words
You/Your Count: [X] | I/My/Me Count: [X] | Ratio: [X]:1

How to Update on PT:
1. Log into your Psychology Today profile
2. Click Edit Profile
3. Go to the Statement/About field
4. Select all existing text and delete
5. Paste new About section
6. Review formatting
7. Save and publish

---

SECTION 3 — OPTIMIZED SPECIALTIES LIST

Top Specialties — Add These First:
1. [Specialty]
2. [Specialty]
3. [Specialty]

Additional Expertise — Add These:
1. [Supporting area]
2. [Supporting area]
3. [Supporting area]

Remove These Completely:
- [Specialty to delete]
- [Specialty to delete]

Why These Changes:
[2-3 sentences — niche focus, market demand, trust signals]

---

SECTION 4 — PRICING AND INSURANCE LANGUAGE

Copy This for Your Rate Section:
[Complete copy-paste pricing language]

Copy This for Your Insurance Section:
[Complete copy-paste insurance language]

Rate Implementation Note:
[Specific recommendation]

---

SECTION 5 — CONTACT AND CONSULTATION COPY

Copy This for Your Consultation Offer:
[Complete copy-paste consultation language]

Copy This for Your Contact Section:
[Complete copy-paste contact language]

---

SECTION 6 — IMPLEMENTATION GUIDE

Week 1 — Core Updates (Do These First):
Day 1-2: Headline
☐ Choose your headline option
☐ Update on PT profile
☐ Verify it displays correctly
☐ Screenshot for records

Day 3-4: About Section
☐ Copy new About section
☐ Paste into PT profile
☐ Review formatting on live profile
☐ Publish

Day 5-7: Specialties
☐ Add top 3 specialties first
☐ Add additional expertise areas
☐ Remove scattered specialties
☐ Verify list on live profile

Week 2 — Supporting Updates:
Days 8-10:
☐ Update pricing language
☐ Update insurance section
☐ Standardize consultation time everywhere

Days 11-14:
☐ Full profile review top to bottom
☐ Check mobile display
☐ Screenshot final version
☐ Email to Practice Edge for 30-day check-in

---

SECTION 7 — SEO KEYWORD STRATEGY

Primary Keywords Now Optimized For:
- [Keyword 1] — where it appears + monthly search volume
- [Keyword 2] — where it appears + monthly search volume
- [Keyword 3] — where it appears + monthly search volume

How to Monitor Results:
- Check PT profile views in your dashboard every Monday
- Google your top keyword weekly to track ranking
- Note inquiry volume month over month in a simple spreadsheet

30/60/90 Day Tracking:
- 30 days: Screenshot profile views + note new inquiry count
- 60 days: Compare to 30-day baseline
- 90 days: Full review — email results to Practice Edge

---

SECTION 8 — BEFORE AND AFTER

| Element | Before | After | Improvement |
|---|---|---|---|
| Practice Edge Score | [stage1_score]/100 | [Projected score]/100 | +[X] points |
| Headline | [Old headline] | [New headline] | Niche + SEO |
| About Section | [Old ratio] | 2:1 you/your | Client-focused |
| Specialties | [X] scattered | [X] focused | Specialist |
| Rate | $[session_rate]/session | $[new rate]/session | Market-aligned |

---

SECTION 9 — SUPPORT AND NEXT STEPS

Your 30-Day Support:
You have 30 days of direct support included. Email support@claritydesignco.com
with any implementation questions. Response within 24 hours on weekdays.

30-Day Check-In:
At the 30-day mark email us with:
- Screenshot of your current PT profile views
- Number of new inquiries since updating
- Any sections you want to revisit

We'll review and send feedback within 48 hours.

What's Next:
Your PT profile is now optimized — but your profile is only as strong as the website
it points to. Most therapists lose 40-60% of PT inquiries because their website does not
match the trust level their profile builds.

If you want your website converting at the same level your profile now does,
Clarity Design Co builds therapy websites designed specifically to turn visitors into
booked clients. Reply to this email or visit claritydesignco.com to learn more.`,
    messages: [
      {
        role: "user",
        content:
          `Please generate the full Stage 3 optimization delivery for this Psychology Today profile:\n\n${profileText}`
            .replace("{{stage1_score}}", stage1Score)
            .replace("{{therapist_name}}", therapistName)
            .replace("{{session_rate}}", sessionRate),
      },
    ],
  });
  return stream;
}
