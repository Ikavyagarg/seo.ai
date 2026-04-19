import { Router } from "express";
import { GenerateContentBody } from "@workspace/api-zod";

const router = Router();

const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const TIMEOUT_MS = 29_000;

router.post("/generate", async (req, res) => {
  const parsed = GenerateContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { targetKeyword, secondaryKeywords, tone } = parsed.data;

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    req.log.error("NVIDIA_API_KEY is not set");
    res.status(500).json({ error: "Server configuration error: missing API key" });
    return;
  }

  const toneInstruction =
    tone === "Professional"
      ? "Write in a formal, authoritative, and polished tone suited for business professionals."
      : tone === "Conversational"
      ? "Write in a friendly, approachable, and conversational tone as if talking to a friend."
      : "Write in a data-driven tone with facts, statistics, and evidence to back every claim.";

  const systemMessage = `You are an elite SEO Strategist. Your goal is to write content that ranks #1 on Google. Rules:
- Use a hook in the intro.
- Maintain 1-2% keyword density.
- Use short paragraphs (max 3 sentences).
- Use H2 and H3 tags for readability.
- End with a strong Call to Action (CTA).
- ${toneInstruction}
- Output ONLY valid HTML (no markdown, no code fences, no preamble). Start directly with an <h1> tag.`;

  const secondaryKwLine = secondaryKeywords
    ? `\nSecondary Keywords (weave these in naturally): ${secondaryKeywords}`
    : "";

  const userMessage = `Write a comprehensive, SEO-optimized blog post targeting the keyword: "${targetKeyword}"${secondaryKwLine}

Requirements:
- Title (H1) must contain the exact keyword "${targetKeyword}"
- First 100 words must include the keyword "${targetKeyword}"
- Use H2 subheadings for major sections
- Use H3 subheadings where appropriate
- Aim for 800-1200 words
- Include a CTA at the end
- Output valid HTML only`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const payload = {
      model: "google/gemma-4-31b-it",
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: userMessage },
      ],
      chat_template_kwargs: {
        enable_thinking: false,
      },
      stream: false,
      temperature: 0.7,
      max_tokens: 2048,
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
