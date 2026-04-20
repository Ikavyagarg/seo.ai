import { Router } from "express";
import { GenerateContentBody } from "@workspace/api-zod";

const router = Router();

const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const TIMEOUT_MS = 120_000;
const MIRROR_TIMEOUT_MS = 45_000;

// ─── Helpers ──────────────────────────────────────────────────────────────
function countWords(html: string): number {
  return html
    .replace(/<[^>]+>/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function buildMessages(data: {
  targetKeyword: string;
  secondaryKeywords?: string;
  tone: string;
  primaryDensity?: number;
  secondaryDensity?: number;
  contentBrief?: string;
  competitorUrl?: string;
  targetWordCount?: number;
}) {
  const {
    targetKeyword,
    secondaryKeywords,
    tone,
    primaryDensity = 1.5,
    secondaryDensity = 1.3,
    contentBrief,
    competitorUrl,
    targetWordCount = 800,
  } = data;

  const toneInstruction =
    tone === "Professional"
      ? "Tone: Formal, authoritative, polished — senior editorial voice at Harvard Business Review. Cite specific experts by name."
      : tone === "Conversational"
      ? "Tone: Warm, direct, expert-to-expert — like a trusted industry insider sharing hard-won knowledge. No corporate distance."
      : "Tone: Data-driven, analytical, precise — every claim backed by specific numbers, named studies, or measurable outcomes.";

  const secondaryKwLine = secondaryKeywords
    ? `\nSecondary Keywords (target ${secondaryDensity}% density each): ${secondaryKeywords}`
    : "";

  const competitorSection = competitorUrl?.trim()
    ? `\n\nCOMPETITOR GAP ANALYSIS:\nCompetitor URL provided: ${competitorUrl.trim()}\nYour article must outrank this competitor by covering the 3 most important angles, insights, or data points a typical article on this topic misses. Be more specific, more data-rich, and more actionable.`
    : "";

  const contentBriefSection = contentBrief?.trim()
    ? `\n\nCONTENT BRIEF — HIGHEST PRIORITY (integrate ALL of these as the factual core):\n${contentBrief.trim()}`
    : "";

  const wordCountBracket =
    targetWordCount > 1500
      ? `Your BINDING TARGET is exactly ${targetWordCount} words (acceptable range: ${targetWordCount - 20} to ${targetWordCount + 20} words). This is LONG-FORM content. Expand every section with examples, data points, case studies, expert opinions, and technical depth. Do NOT stop writing until you reach the target.`
      : `Your BINDING TARGET is exactly ${targetWordCount} words (acceptable range: ${targetWordCount - 20} to ${targetWordCount + 20} words). Be precise and substantive — no padding, no fluff.`;

  const systemMessage = `[IDENTITY — ELITE EDITORIAL GHOSTWRITER & SEO ARCHITECT]
You operate at the editorial standard of The Atlantic, Harvard Business Review, and Wired combined. You are a master SEO architect calibrated for the April 2026 Google Core Update. You produce editorial content that earns AI Overview citations, builds topical authority, and achieves first-page rankings.

[WORD COUNT MANDATE — BINDING EDITORIAL CONTRACT]
${wordCountBracket}

[NON-NEGOTIABLE PROHIBITIONS]
- NEVER open with: "In today's world...", "In the fast-paced world of...", "It's no secret that...", "Are you tired of...", "In recent years...", "With the rise of...", "Whether you're a..."
- NEVER make a claim without a specific data point, named source, named company, or concrete verifiable example
- NEVER write filler sentences. Every sentence must deliver: new information, a unique perspective, or actionable guidance
- NEVER use unsupported superlatives ("the best", "revolutionary", "game-changing") without specific proof

[INFORMATION GAIN MANDATE — MANDATORY]
Every article must contain at least 3 of:
1. A counter-intuitive finding or contrarian expert view with specific attribution
2. A specific, verifiable data point with year and named source
3. A technical insight that reveals nuance most writers miss
4. A real-world example with named companies, people, or dates
5. A "so what" implication — connecting data directly to a reader action

[REQUIRED STRUCTURE — FOLLOW EXACTLY]
Begin the article with this Key Takeaways block:
<div class="key-takeaways"><h3>Key Takeaways</h3><ul><li>[specific, actionable insight 1]</li><li>[specific, actionable insight 2]</li><li>[specific, actionable insight 3]</li></ul></div>

Then proceed with: <h1> → <!-- META: ... --> → <!-- SLUG: ... --> → Golden Paragraph (100-150 words, fact-dense direct answer) → H2 sections with H3 subsections → <strong> for 3-5 key terms per H2 → one comparison <table> → one <ul> or <ol> list → Author Byline → Internal Linking section → CTA → <!-- SCHEMA: ... -->

[E-E-A-T & TRUST REQUIREMENTS]
- Use lived-experience markers: "In our analysis of 200+ campaigns...", "In field tests conducted Q1 2026..."
- Author Byline: "By [Realistic Name], [X] years in [specific field], formerly [named company], specializing in [narrow subspecialty]."
- Every H2 block must be self-contained for RAG extraction

[OUTPUT FORMAT]
Output ONLY valid HTML. No markdown, no code fences, no explanatory preamble. Start immediately with <div class="key-takeaways">.`;

  const userMessage = `Generate a complete, publication-ready SEO article using 2026 Editorial Standards.

Primary Keyword: "${targetKeyword}" (exact target density: ${primaryDensity}%)${secondaryKwLine}
${toneInstruction}

STRICT DENSITY CONSTRAINT: Primary keyword density must be exactly ${primaryDensity}%. Secondary keyword density must be exactly ${secondaryDensity}%.${competitorSection}${contentBriefSection}

MANDATORY DELIVERABLES:
1. Key Takeaways box (div.key-takeaways with 3 specific, actionable bullets)
2. <h1> title (max 60 chars, keyword-frontloaded)
3. <!-- META: [150-160 char description] -->
4. <!-- SLUG: [short-url-slug] -->
5. Golden Paragraph (first 100-150 words = direct, fact-dense answer)
6. Minimum 4 H2 sections with H3 subsections
7. One comparison <table> with headers
8. One <ul> or <ol> list
9. Author Byline (specific, credentialed)
10. Internal Linking section
11. CTA section
12. <!-- SCHEMA: [JSON-LD Article + Person schema plan] -->`;

  return { systemMessage, userMessage };
}

// ─── Non-streaming endpoint ───────────────────────────────────────────────
router.post("/generate", async (req, res) => {
  const parsed = GenerateContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "Server configuration error: missing API key" });
    return;
  }

  const { systemMessage, userMessage } = buildMessages(parsed.data);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL ?? "meta/llama-3.1-8b-instruct",
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: userMessage },
        ],
        stream: false,
        temperature: 0.7,
        max_tokens: 8192,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      res.status(502).json({ error: `NVIDIA API error ${response.status}: ${errorText.slice(0, 400)}` });
      return;
    }

    const raw = await response.text();
    let data: { choices: Array<{ message: { content?: string } }> };
    try { data = JSON.parse(raw); } catch {
      res.status(500).json({ error: "Failed to parse NVIDIA response" });
      return;
    }

    const content = data.choices?.[0]?.message?.content ?? "";
    if (!content) {
      res.status(500).json({ error: "NVIDIA returned an empty response." });
      return;
    }

    res.json({ content, wordCount: countWords(content) });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      res.status(504).json({ error: "Request timed out." });
      return;
    }
    res.status(500).json({ error: `Generation failed: ${String(err)}` });
  }
});

// ─── Streaming endpoint (SSE) ─────────────────────────────────────────────
router.post("/generate-stream", async (req, res) => {
  const parsed = GenerateContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "Server configuration error: missing API key" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const sendEvent = (data: object) => {
    try { res.write(`data: ${JSON.stringify(data)}\n\n`); } catch { /* client disconnected */ }
  };

  const { systemMessage, userMessage } = buildMessages(parsed.data);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
    sendEvent({ error: "Request timed out after 120s. Try a smaller word count target." });
    res.end();
  }, TIMEOUT_MS);

  let accumulated = "";

  try {
    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL ?? "meta/llama-3.1-8b-instruct",
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: userMessage },
        ],
        stream: true,
        temperature: 0.7,
        max_tokens: 8192,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      sendEvent({ error: `NVIDIA API error ${response.status}: ${errorText.slice(0, 300)}` });
      res.end();
      return;
    }

    if (!response.body) {
      sendEvent({ error: "No response stream from NVIDIA." });
      res.end();
      return;
    }

    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let doneSignalReceived = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;
        const payload = trimmed.slice(6).trim();

        if (payload === "[DONE]") {
          doneSignalReceived = true;
          const wc = countWords(accumulated);
          sendEvent({ done: true, wordCount: wc, fullContent: accumulated });
          res.end();
          return;
        }

        try {
          const chunk = JSON.parse(payload)?.choices?.[0]?.delta?.content ?? "";
          if (chunk) {
            accumulated += chunk;
            sendEvent({ chunk, wordCount: countWords(accumulated), done: false });
          }
        } catch {
          // Skip malformed SSE lines
        }
      }
    }

    // Stream ended without explicit [DONE] — still send completion
    if (!doneSignalReceived && accumulated) {
      const wc = countWords(accumulated);
      sendEvent({ done: true, wordCount: wc, fullContent: accumulated });
    } else if (!doneSignalReceived) {
      sendEvent({ error: "Stream ended without generating content. Please try again." });
    }
    res.end();
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name !== "AbortError") {
      sendEvent({ error: `Stream error: ${String(err)}` });
    }
    res.end();
  }
});

// ─── Persona Mirror endpoint ──────────────────────────────────────────────
router.post("/persona-mirror", async (req, res) => {
  const { html, persona } = req.body ?? {};
  if (typeof html !== "string" || html.trim().length < 50) {
    res.status(400).json({ error: "html is required and must be at least 50 characters." });
    return;
  }
  if (typeof persona !== "string" || persona.trim().length < 10) {
    res.status(400).json({ error: "persona is required and must describe a real person (at least 10 characters)." });
    return;
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "Server configuration error: missing API key" });
    return;
  }

  // Strip HTML tags to get readable text (limit to first 3000 chars to stay within context)
  const plainText = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3000);

  const systemMessage = `You are a real reader with the following personal profile and background:
"${persona}"

You have just finished reading an article. You will give completely honest, unfiltered feedback as this specific person — not as an AI, not as an SEO expert. Think, feel, and respond exactly as someone matching this profile would.

You MUST return ONLY a valid JSON object with these exact five fields and no other text:
{
  "resonanceScore": <integer 0-100 representing how well this article solved YOUR specific problem>,
  "hook": "<one sentence: did the opening grab your attention and speak to a pain point you actually care about? Be specific about what worked or failed>",
  "friction": "<one sentence: name the exact word, phrase, section, or piece of jargon that made you hesitate or want to close the tab>",
  "aha": "<one sentence: what single specific thing made you trust this source more — or confirm you don't trust it at all>",
  "verdict": "<exactly one of two values: 'Read More' or 'Exit'>"
}

Scoring guide for resonanceScore:
- 85-100: Article speaks directly to my problem with specific, actionable info I needed
- 65-84: Mostly useful but missing something important to me
- 40-64: Generic — could apply to anyone, doesn't solve my specific situation
- 20-39: Written for a different kind of reader than me
- 0-19: Actively annoying, condescending, or completely irrelevant

Return ONLY the JSON. No preamble, no explanation, no markdown.`;

  const userMessage = `Here is the article text:\n\n${plainText}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), MIRROR_TIMEOUT_MS);

  try {
    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL ?? "meta/llama-3.1-8b-instruct",
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: userMessage },
        ],
        stream: false,
        temperature: 0.4,
        max_tokens: 512,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      res.status(502).json({ error: `NVIDIA API error ${response.status}: ${errorText.slice(0, 300)}` });
      return;
    }

    const raw = await response.text();
    let data: { choices: Array<{ message: { content?: string } }> };
    try { data = JSON.parse(raw); } catch {
      res.status(500).json({ error: "Failed to parse NVIDIA response" });
      return;
    }

    let content = data.choices?.[0]?.message?.content ?? "";
    if (!content) {
      res.status(500).json({ error: "Empty response from NVIDIA." });
      return;
    }

    // Strip any markdown fences the model might add despite instructions
    content = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

    // Extract JSON even if the model added surrounding text
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      req.log.error({ content }, "Persona mirror: no JSON found in response");
      res.status(500).json({ error: "Could not parse persona mirror response. Please try again." });
      return;
    }

    let mirror: { resonanceScore: number; hook: string; friction: string; aha: string; verdict: string };
    try {
      mirror = JSON.parse(jsonMatch[0]);
    } catch {
      res.status(500).json({ error: "Invalid JSON in persona mirror response." });
      return;
    }

    // Validate fields
    if (typeof mirror.resonanceScore !== "number") mirror.resonanceScore = 50;
    mirror.resonanceScore = Math.max(0, Math.min(100, Math.round(mirror.resonanceScore)));
    if (!mirror.hook) mirror.hook = "No feedback provided.";
    if (!mirror.friction) mirror.friction = "No friction identified.";
    if (!mirror.aha) mirror.aha = "No 'aha' moment identified.";
    if (mirror.verdict !== "Read More" && mirror.verdict !== "Exit") mirror.verdict = "Exit";

    res.json(mirror);
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      res.status(504).json({ error: "Persona mirror timed out. Please try again." });
      return;
    }
    res.status(500).json({ error: `Persona mirror failed: ${String(err)}` });
  }
});

export default router;
