import { Router } from "express";
import { GenerateContentBody } from "@workspace/api-zod";

const router = Router();

const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODEL = process.env.NVIDIA_MODEL ?? "google/gemma-4-31b-it";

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

  try {
    const response = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: userMessage },
        ],
        chat_template_kwargs: {
          enable_thinking: false,
        },
        temperature: 0.7,
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      req.log.error({ status: response.status, errorText }, "NVIDIA API error");
      res.status(500).json({ error: `AI generation failed: ${response.statusText}` });
      return;
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };
    console.log(JSON.stringify(data));

    const content = data.choices?.[0]?.message?.content ?? "";

    const wordCount = content
      .replace(/<[^>]+>/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    res.json({ content, wordCount });
  } catch (err) {
    req.log.error({ err }, "Error calling NVIDIA API");
    res.status(500).json({ error: "Failed to generate content" });
  }
});

export default router;
