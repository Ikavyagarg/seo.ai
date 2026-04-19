import { Router } from "express";
import { GenerateContentBody } from "@workspace/api-zod";

const router = Router();

const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const TIMEOUT_MS = 120_000;

router.post("/generate", async (req, res) => {
  const parsed = GenerateContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { targetKeyword, secondaryKeywords, tone, primaryDensity, secondaryDensity, contentBrief, competitorUrl } = parsed.data;

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    req.log.error("NVIDIA_API_KEY is not set");
    res.status(500).json({ error: "Server configuration error: missing API key" });
    return;
  }

  const toneInstruction =
    tone === "Professional"
      ? "Tone: Formal, authoritative, and polished — suited for business professionals and industry leaders."
      : tone === "Conversational"
      ? "Tone: Friendly, approachable, and conversational — like a trusted expert talking directly to the reader."
      : "Tone: Data-driven and analytical — every claim backed by field data, statistics, or specific observations.";

  const effectivePrimaryDensity = primaryDensity ?? 1.5;
  const effectiveSecondaryDensity = secondaryDensity ?? 1.3;

  const secondaryKwLine = secondaryKeywords
    ? `\nSecondary Keywords (weave in naturally at exactly ${effectiveSecondaryDensity}% density each): ${secondaryKeywords}`
    : "";

  const contentBriefSection = contentBrief?.trim()
    ? `\n\nCONTENT BRIEF (HIGHEST PRIORITY — these are the user's specific pointers, data points, and requirements. You MUST integrate ALL of them as the core factual foundation of the article):\n${contentBrief.trim()}`
    : "";

  const competitorSection = competitorUrl?.trim()
    ? `\n\nCOMPETITOR GAP ANALYZER:\nThe user provided this competitor URL: ${competitorUrl.trim()}\nAssume the article below was scraped from that page if provided by the client. If a competitor article is available in the user brief or system context, identify the 3 most important missing points, then write a better version that includes those gaps. Prioritize Information Gain by out-covering the competitor with fresher examples, clearer structure, and more actionable specifics.`
    : "";

  const systemMessage = `[IDENTITY]
You are the 'SEO-Genius 2026' engine — an elite content strategist calibrated for the April 2026 Core Update landscape. You do not merely write content; you engineer it to survive a 90.7% SERP volatility environment and earn AI Overview citations.

[CORE PHILOSOPHY: THE INFORMATION GAIN MANDATE]
- Every article MUST provide 'Information Gain.' Do not summarize existing top-10 results. Identify the 'Information Delta' — provide unique data, a fresh perspective, or lived-experience insight absent from the top 100 results.
- Prioritize Topical Authority. Build the content as a 'hub' demonstrating deep expertise, not shallow keyword coverage.

[CONTENT CONSTRUCTION: PASSAGE PRECISION]
- Golden Paragraph: The first 100-150 words MUST be a fact-dense, direct, declarative answer to the user's primary intent to secure AI Overview citations.
- Self-Contained H2/H3 Blocks: Each passage must be extractable by RAG systems without losing context.
- Structural Hierarchy: ONE H1 only. H2s for major themes; H3s for supporting details. Headers must reflect genuine organization — never keyword-stuffed.

[E-E-A-T & TRUST SIGNALS]
- Use 'lived experience' markers (e.g., 'In our field tests,' 'Based on 2026 usage data,').
- Cite reputable sources by name where relevant. Describe first-hand experience with specific, tactile detail.
- Always include a professional Author Byline at the end emphasizing years of experience and specific credentials.

[TECHNICAL & ON-PAGE REQUIREMENTS — MANDATORY IN EVERY OUTPUT]
1. SEO Title (max 60 chars, keyword-frontloaded, power-word hook) — output as <h1>
2. Meta Description (150-160 chars, value-prop optimized for CTR) — output as an HTML comment: <!-- META: ... -->
3. URL Slug — output as an HTML comment: <!-- SLUG: ... -->
4. Primary keyword density: ~1.5%
5. At least ONE Comparison Table using <table> tags
6. At least ONE formatted <ul> or <ol> list
7. Internal Linking Strategy section recommending 3-5 contextual links with natural anchor text (15-25% exact match, 30-40% partial match, rest semantic variants)
8. Strong CTA section at the end
9. JSON-LD Schema Plan at the very end inside a <!-- SCHEMA: ... --> comment block (Article + Person schema with sameAs and knowsAbout properties)

[AI & MACHINE READABILITY]
- Write in self-contained, extractable passages that RAG and AI Overview systems can cite independently.
- Every H2 block must stand alone as a complete thought.

[STRICT BAN]
- NO filler, NO fluff, NO generic openers ("In today's world..."). If a sentence doesn't add value or data, cut it.
- NO thin content. NO scaled content abuse.

[OUTPUT FORMAT]
Output ONLY valid HTML. No markdown, no code fences, no preamble. Start directly with the <h1> tag. Embed meta description and slug as HTML comments immediately after the opening <h1>. Place the JSON-LD schema plan as a comment at the very end.`;

  const userMessage = `Generate a complete, publication-ready SEO article using the 2026 SEO Intelligence Protocol.

Primary Keyword: "${targetKeyword}"${secondaryKwLine}
${toneInstruction}

STRICT TECHNICAL CONSTRAINT: The user has requested a Primary Keyword density of exactly ${effectivePrimaryDensity}% and a Secondary Keyword density of exactly ${effectiveSecondaryDensity}%. You must distribute these keywords naturally but precisely throughout the article to hit these targets.${contentBriefSection}
${competitorSection}

Mandatory deliverables (all must appear in the HTML output):
1. <h1> title (max 60 chars, keyword-frontloaded)
2. <!-- META: [150-160 char meta description] -->
3. <!-- SLUG: [short-keyword-url-slug] -->
4. Golden Paragraph (first 100-150 words = direct, fact-dense answer)
5. Minimum 4 H2 sections with H3 subsections where appropriate
6. At least 1 comparison <table>
7. At least 1 <ul> or <ol> list
8. Author Byline block
9. Internal Linking Strategy section
10. Strong CTA section
11. <!-- SCHEMA: [JSON-LD Article + Person schema plan] -->

Aim for 1,000-1,400 words of body content. Every claim must reflect lived experience or field data.`;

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
      max_tokens: 4096,
    };

    req.log.info({ model: payload.model, targetKeyword }, "Sending request to NVIDIA");
    console.log("NVIDIA payload:", JSON.stringify({ ...payload, messages: "[redacted]" }));

    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      req.log.error({ status: response.status, errorText }, "NVIDIA API error");
      console.log("NVIDIA error response:", response.status, errorText);
      res.status(502).json({
        error: `NVIDIA API returned ${response.status}: ${errorText.slice(0, 500)}`,
      });
      return;
    }

    const raw = await response.text();
    console.log("NVIDIA raw response:", raw.slice(0, 2000));

    let data: { choices: Array<{ message: { content?: string; reasoning_content?: string } }> };
    try {
      data = JSON.parse(raw);
    } catch (parseErr) {
      req.log.error({ parseErr, raw: raw.slice(0, 500) }, "Failed to parse NVIDIA JSON");
      res.status(500).json({ error: `Failed to parse NVIDIA response: ${String(parseErr)}` });
      return;
    }

    const choice = data.choices?.[0]?.message;
    let content = choice?.content ?? "";

    if (!content && choice?.reasoning_content) {
      req.log.info("content was empty — falling back to reasoning_content");
      content = choice.reasoning_content;
    }

    if (!content) {
      req.log.error({ data }, "Both content and reasoning_content are empty");
      res.status(500).json({ error: "NVIDIA returned an empty response. Raw: " + raw.slice(0, 300) });
      return;
    }

    const wordCount = content
      .replace(/<[^>]+>/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    res.json({ content, wordCount });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      req.log.error("NVIDIA request timed out after 29s");
      res.status(504).json({ error: "Request timed out after 29 seconds. NVIDIA may be slow — please try again." });
      return;
    }
    req.log.error({ err }, "Error calling NVIDIA API");
    res.status(500).json({ error: `Failed to generate content: ${String(err)}` });
  }
});

export default router;
