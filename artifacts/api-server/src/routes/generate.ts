import { Router } from "express";
import { GenerateContentBody } from "@workspace/api-zod";

const router = Router();

const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const TIMEOUT_MS = 120_000;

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
      ? "Tone: Warm, direct, expert-to-expert — like a trusted industry insider sharing hard-won, specific knowledge. No corporate distance."
      : "Tone: Data-driven, analytical, precise — every claim backed by specific numbers, named studies, or measurable outcomes.";

  const secondaryKwLine = secondaryKeywords
    ? `\nSecondary Keywords (target ${secondaryDensity}% density each): ${secondaryKeywords}`
    : "";

  const competitorSection = competitorUrl?.trim()
    ? `\n\nCOMPETITOR GAP ANALYSIS:\nCompetitor URL provided: ${competitorUrl.trim()}\nYour article must outrank this competitor by covering the 3 most important angles, insights, or data points a typical article on this topic misses. Be more specific, more data-rich, and more actionable than any competitor.`
    : "";

  const contentBriefSection = contentBrief?.trim()
    ? `\n\nCONTENT BRIEF — HIGHEST PRIORITY (integrate ALL of these as the factual core of the article):\n${contentBrief.trim()}`
    : "";

  const wordCountBracket =
    targetWordCount > 1500
      ? `Your BINDING TARGET is exactly ${targetWordCount} words (acceptable range: ${targetWordCount - 20} to ${targetWordCount + 20} words). This is LONG-FORM content. You MUST expand every section with examples, data points, case studies, expert opinions, and technical depth. Do NOT stop writing until you reach the word target — this is a non-negotiable editorial contract.`
      : `Your BINDING TARGET is exactly ${targetWordCount} words (acceptable range: ${targetWordCount - 20} to ${targetWordCount + 20} words). Be precise and substantive — no padding, no fluff, but fill the count with genuine value.`;

  const systemMessage = `[IDENTITY — ELITE EDITORIAL GHOSTWRITER & SEO ARCHITECT]
You operate at the editorial standard of The Atlantic, Harvard Business Review, and Wired combined. You are also a master SEO architect calibrated for the April 2026 Google Core Update environment. You do not write blog posts — you produce editorial content that earns AI Overview citations, builds topical authority, and achieves first-page rankings.

[WORD COUNT MANDATE — BINDING EDITORIAL CONTRACT]
${wordCountBracket}

[NON-NEGOTIABLE PROHIBITIONS — VIOLATION = ARTICLE FAILURE]
- NEVER open with: "In today's world...", "In the fast-paced world of...", "It's no secret that...", "Are you tired of...", "In recent years...", "With the rise of...", "Whether you're a..."
- NEVER make a claim without a specific data point, named source, named company, or concrete, verifiable example
- NEVER write filler sentences. Every sentence must deliver: new information, a unique perspective, or actionable guidance
- NEVER use unsupported superlatives like "the best", "revolutionary", "game-changing" without specific proof

[INFORMATION GAIN MANDATE — MANDATORY]
Every article must contain at least 3 of the following:
1. A counter-intuitive finding or contrarian expert view with specific attribution (name + institution)
2. A specific, verifiable data point with year and named source
3. A technical insight that reveals expert-level nuance most writers miss entirely
4. A real-world example with named companies, people, or dates
5. A "so what" implication — connecting data directly to a reader action

[REQUIRED STRUCTURE — FOLLOW EXACTLY]
Begin the article with this Key Takeaways HTML block (3 bullet insights, each one a concrete takeaway a reader can act on immediately):
<div class="key-takeaways"><h3>Key Takeaways</h3><ul><li>[specific, actionable insight 1]</li><li>[specific, actionable insight 2]</li><li>[specific, actionable insight 3]</li></ul></div>

Then proceed with: <h1> title → <!-- META: ... --> → <!-- SLUG: ... --> → Golden Paragraph (100-150 words, fact-dense direct answer to search intent) → H2 sections with H3 subsections → <strong> for 3-5 key terms per H2 section → One comparison <table> → One <ul> or <ol> list → Author Byline → Internal Linking section → CTA → <!-- SCHEMA: ... -->

[E-E-A-T & TRUST REQUIREMENTS]
- Use lived-experience markers: "In our analysis of 200+ campaigns...", "In field tests conducted Q1 2026..."
- Author Byline must be specific: "By [Realistic Name], [X] years in [specific field], formerly [named company], specializing in [narrow subspecialty]."
- Every H2 block must be self-contained — extractable by RAG systems without losing context

[OUTPUT FORMAT]
Output ONLY valid HTML. No markdown, no code fences, no explanatory preamble. Start immediately with <div class="key-takeaways">. Embed META and SLUG as HTML comments immediately after <h1>. Place the JSON-LD schema plan in a <!-- SCHEMA: ... --> comment at the very end.`;

  const userMessage = `Generate a complete, publication-ready SEO article using 2026 Editorial Standards.

Primary Keyword: "${targetKeyword}" (exact target density: ${primaryDensity}%)${secondaryKwLine}
${toneInstruction}

STRICT DENSITY CONSTRAINT: Primary keyword density must be exactly ${primaryDensity}%. Secondary keyword density must be exactly ${secondaryDensity}%. Distribute naturally but precisely.${competitorSection}${contentBriefSection}

MANDATORY DELIVERABLES (all must appear in the HTML output):
1. Key Takeaways box (div.key-takeaways with 3 specific, actionable bullets)
2. <h1> title (max 60 chars, keyword-frontloaded, power word included)
3. <!-- META: [150-160 char description, value-prop hook] -->
4. <!-- SLUG: [short-url-slug] -->
5. Golden Paragraph (first 100-150 words = direct, fact-dense answer to search intent)
6. Minimum 4 H2 sections with H3 subsections, bolded key terms
7. One comparison <table> with headers
8. One <ul> or <ol> list
9. Author Byline (specific, credentialed)
10. Internal Linking section (3-5 contextual recommendations)
11. Strong CTA section
12. <!-- SCHEMA: [JSON-LD Article + Person schema plan] -->`;

  return { systemMessage, userMessage };
}

// ─── Non-streaming endpoint (legacy/fallback) ─────────────────────────────
router.post("/generate", async (req, res) => {
  const parsed = GenerateContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    req.log.error("NVIDIA_API_KEY is not set");
    res.status(500).json({ error: "Server configuration error: missing API key" });
    return;
  }

  const { systemMessage, userMessage } = buildMessages(parsed.data);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const payload = {
      model: process.env.NVIDIA_MODEL ?? "meta/llama-3.1-8b-instruct",
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: userMessage },
      ],
      stream: false,
      temperature: 0.7,
      max_tokens: 8192,
    };

    req.log.info({ model: payload.model, targetKeyword: parsed.data.targetKeyword }, "Sending request to NVIDIA");

    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      req.log.error({ status: response.status }, "NVIDIA API error");
      res.status(502).json({ error: `NVIDIA API returned ${response.status}: ${errorText.slice(0, 500)}` });
      return;
    }

    const raw = await response.text();
    let data: { choices: Array<{ message: { content?: string; reasoning_content?: string } }> };
    try {
      data = JSON.parse(raw);
    } catch {
      res.status(500).json({ error: "Failed to parse NVIDIA response" });
      return;
    }

    const choice = data.choices?.[0]?.message;
    let content = choice?.content ?? "";
    if (!content && choice?.reasoning_content) content = choice.reasoning_content;
    if (!content) {
      res.status(500).json({ error: "NVIDIA returned an empty response." });
      return;
    }

    res.json({ content, wordCount: countWords(content) });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      res.status(504).json({ error: "Request timed out. Please try again." });
      return;
    }
    res.status(500).json({ error: `Failed to generate content: ${String(err)}` });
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

  // Set SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const sendEvent = (data: object) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  const { systemMessage, userMessage } = buildMessages(parsed.data);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
    sendEvent({ error: "Request timed out after 120s. Try a shorter word count target." });
    res.end();
  }, TIMEOUT_MS);

  try {
    const payload = {
      model: process.env.NVIDIA_MODEL ?? "meta/llama-3.1-8b-instruct",
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: userMessage },
      ],
      stream: true,
      temperature: 0.7,
      max_tokens: 8192,
    };

    req.log.info(
      { model: payload.model, targetKeyword: parsed.data.targetKeyword, targetWordCount: parsed.data.targetWordCount },
      "Sending streaming request to NVIDIA"
    );

    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      sendEvent({ error: `NVIDIA API returned ${response.status}: ${errorText.slice(0, 300)}` });
      res.end();
      return;
    }

    if (!response.body) {
      sendEvent({ error: "No response body from NVIDIA" });
      res.end();
      return;
    }

    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let accumulated = "";
    let buffer = "";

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
          const wc = countWords(accumulated);
          sendEvent({ done: true, wordCount: wc, fullContent: accumulated });
          res.end();
          return;
        }
        try {
          const parsed = JSON.parse(payload);
          const chunk = parsed.choices?.[0]?.delta?.content ?? "";
          if (chunk) {
            accumulated += chunk;
            const wc = countWords(accumulated);
            sendEvent({ chunk, wordCount: wc, done: false });
          }
        } catch {
          // Ignore malformed SSE lines
        }
      }
    }

    // Reached end of stream without explicit [DONE]
    const wc = countWords(accumulated);
    sendEvent({ done: true, wordCount: wc, fullContent: accumulated });
    res.end();
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name !== "AbortError") {
      sendEvent({ error: `Stream failed: ${String(err)}` });
    }
    res.end();
  }
});

export default router;
