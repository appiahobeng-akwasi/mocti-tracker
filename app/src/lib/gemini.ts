/*
  Thin Gemini REST client. Server-side only (uses GEMINI_API_KEY which is
  not exposed to the browser). Returns null when no key is configured so
  callers can fall back to a static template — never throws on missing key.
*/

const ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

interface GeneratePromptInput {
  /*
    System / instruction text. We pass this as the systemInstruction field
    so it isn't part of the user turn.
  */
  system?: string;
  /* The actual user prompt. */
  prompt: string;
  /* Defaults to 0.7 for creative-but-grounded drafts. */
  temperature?: number;
  /* Defaults to 512 tokens, enough for a paragraph or two. */
  maxOutputTokens?: number;
}

export async function generateText(input: GeneratePromptInput): Promise<string | null> {
  const key = import.meta.env.GEMINI_API_KEY;
  if (!key) return null;

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
    generationConfig: {
      temperature: input.temperature ?? 0.7,
      maxOutputTokens: input.maxOutputTokens ?? 512,
    },
  };
  if (input.system) {
    body.systemInstruction = { parts: [{ text: input.system }] };
  }

  const resp = await fetch(`${ENDPOINT}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    console.error('[gemini] request failed', resp.status, detail.slice(0, 400));
    return null;
  }

  const json = (await resp.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };
  const text = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();
  return text && text.length > 0 ? text : null;
}
