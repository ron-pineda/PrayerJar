import { generateText, Output, gateway } from 'ai';
import { z } from 'zod';

const MODEL = gateway('anthropic/claude-haiku-4.5');

const categorizationSchema = z.object({
  category: z.enum([
    'health', 'family', 'financial', 'grief', 'gratitude',
    'guidance', 'relationships', 'work_career', 'spiritual_growth', 'other',
  ]),
  tags: z.array(z.string()).max(5),
  verse: z.string(),
});

const moderationSchema = z.object({
  safe: z.boolean(),
  reason: z.string().optional(),
  selfHarm: z.boolean().default(false),
});

export async function categorizePrayer(content: string): Promise<{
  category: z.infer<typeof categorizationSchema>['category'];
  tags: string[];
  verse: string | null;
}> {
  // A category is a nicety; the prayer is not. When the AI gateway fails or
  // takes over 8s, save the prayer as 'other' instead of failing the post
  // (pj-s28-21). Logged as an error because it means the gateway is down.
  try {
    const { output } = await Promise.race([
      generateText({
        model: MODEL,
        output: Output.object({ schema: categorizationSchema }),
        prompt: `Categorize this prayer request for a Christian prayer website.

Return:
- category: the single best category from the enum
- tags: up to 5 specific descriptive tags (lowercase, e.g. "surgery", "job loss")
- verse: one relevant Bible verse reference (e.g. "Isaiah 41:10" or "Psalm 23:1")

Prayer: "${content}"`,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('categorization timeout')), 8000),
      ),
    ]);
    if (!output) throw new Error('AI categorization returned no output');
    return output;
  } catch (err) {
    console.error('[categorizePrayer] failed, saving as uncategorized:', err);
    return { category: 'other', tags: [], verse: null };
  }
}

export async function moderateContent(content: string): Promise<{
  safe: boolean;
  reason?: string;
  selfHarm: boolean;
  /** Set when nothing was checked. `safe` is then only a default. */
  unavailable?: true;
}> {
  // Fail open after 8s: we'd rather let a borderline message through than
  // hang the user's UI when the AI gateway is slow or unreachable. Reports
  // and post-moderation handle anything we miss.
  try {
    const { output } = await Promise.race([
      generateText({
        model: MODEL,
        output: Output.object({ schema: moderationSchema }),
        prompt: `Review this content for a Christian prayer website. Most prayer requests are genuine and should be marked safe.

Flag as unsafe only if the content contains: spam/advertisements, hate speech, explicit sexual content, harassment targeting a specific person, or content unrelated to prayer/faith.

Set selfHarm: true if the content suggests the person may be in crisis or considering self-harm (so we can show crisis resources).

Content: "${content}"`,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('moderation timeout')), 8000),
      ),
    ]);
    if (!output) {
      console.warn('[moderateContent] AI returned no output, failing open');
      return { safe: true, selfHarm: false, unavailable: true };
    }
    return output;
  } catch (err) {
    console.warn('[moderateContent] failed, failing open:', err);
    return { safe: true, selfHarm: false, unavailable: true };
  }
}

export async function moderateImage(imageUrl: string): Promise<{
  safe: boolean;
  reason?: string;
}> {
  const { output } = await generateText({
    model: MODEL,
    output: Output.object({
      schema: z.object({
        safe: z.boolean(),
        reason: z.string().optional(),
      }),
    }),
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'Review this image for a Christian prayer website. Mark as unsafe only if it contains: nudity, graphic violence, hate symbols, explicit content, or spam/advertisements. Most prayer-related photos (people, nature, hospitals, churches) are safe.',
          },
          {
            type: 'image',
            image: imageUrl,
          },
        ],
      },
    ],
  });
  if (!output) throw new Error('AI image moderation returned no output');
  return output;
}
