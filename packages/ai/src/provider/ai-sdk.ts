import type {
  AltTextProposalDraft,
  LinkNameProposalDraft,
  LinkOnlyProposalDraft,
  SensoryInstructionProposalDraft,
  DescriptiveTextProposalDraft,
  ImageTextProposalDraft,
  ErrorSuggestionProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider, ImageInput } from './index.js';

/**
 * Providers reachable with a single API key via the Vercel AI SDK. Bedrock and
 * Vertex are intentionally excluded here: they authenticate with IAM/credential
 * sets rather than one key, so they belong to a separate follow-up.
 */
export type AISDKProviderName = 'anthropic' | 'openai' | 'google';

export const SUPPORTED_PROVIDERS: readonly AISDKProviderName[] = ['anthropic', 'openai', 'google'];

export function isSupportedProvider(value: string): value is AISDKProviderName {
  return (SUPPORTED_PROVIDERS as readonly string[]).includes(value);
}

/**
 * Default model per provider. Cheap, widely-available models suited to the tiny
 * generation tasks here (short alt text, one vision call). Model IDs are NOT
 * portable across providers — each provider gets its own. Override with
 * `A11Y_AI_MODEL`.
 */
export const DEFAULT_MODELS: Record<AISDKProviderName, string> = {
  anthropic: 'claude-haiku-4-5',
  openai: 'gpt-4o-mini',
  google: 'gemini-1.5-flash',
};

export interface AIConfig {
  provider: AISDKProviderName;
  model: string;
  /** May be empty: an empty key means the provider is configured but unavailable. */
  apiKey: string;
}

// Structural stand-ins so this module does not need `ai`'s types at compile
// time — the SDK is dynamically imported so it stays out of the load path (and
// the action bundle) until a generation actually runs.
export type LanguageModel = unknown;

type ImagePart = { type: 'image'; image: string; mediaType: string };
type TextPart = { type: 'text'; text: string };
type UserMessage = { role: 'user'; content: string | Array<TextPart | ImagePart> };

export interface GenerateTextArgs {
  model: LanguageModel;
  prompt?: string;
  messages?: UserMessage[];
  maxOutputTokens: number;
}

export type GenerateTextFn = (args: GenerateTextArgs) => Promise<{ text: string }>;
export type ModelFactory = (config: AIConfig) => Promise<LanguageModel> | LanguageModel;

export interface GenerateObjectArgs {
  model: LanguageModel;
  /** A text-only prompt; mutually exclusive with `messages` (used for vision). */
  prompt?: string;
  /** Multimodal messages (text + image parts) for a vision structured call. */
  messages?: UserMessage[];
  /** A plain JSON-schema object; the default impl wraps it with the SDK's `jsonSchema`. */
  schema: unknown;
  maxOutputTokens: number;
}

export type GenerateObjectFn = (args: GenerateObjectArgs) => Promise<{ object: unknown }>;

/** Injection seam for tests — fakes replace the SDK without module mocking. */
export interface AISDKProviderDeps {
  generateText?: GenerateTextFn;
  generateObject?: GenerateObjectFn;
  modelFactory?: ModelFactory;
}

/**
 * JSON schema for the structured alt-text proposal. Kept as a plain object (not a
 * zod schema) so the whole structured path stays out of the test import graph —
 * the default impl wraps it with the SDK's `jsonSchema` at the one dynamic-import
 * boundary; a test's fake `generateObject` ignores it.
 */
const ALT_TEXT_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['altText', 'confidence', 'rationale'],
  properties: {
    altText: {
      type: 'string',
      description: 'Concise, descriptive alt text specific to THIS image, from the context.',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in [0,1] that this alt text is accurate and specific to this image, scored against: (a) context sufficiency, (b) specificity to this image rather than a generic guess, (c) no filler or hedging. Low when the context is thin.',
    },
    rationale: {
      type: 'string',
      description: 'One sentence: what in the context supports this alt text (or why you are unsure).',
    },
  },
} as const;

/**
 * JSON schema for the structured link-purpose proposal (WCAG 2.4.4). Mirrors
 * {@link ALT_TEXT_PROPOSAL_SCHEMA}; kept a plain object for the same reason.
 */
const LINK_NAME_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['linkText', 'confidence', 'rationale'],
  properties: {
    linkText: {
      type: 'string',
      description:
        'Concise, descriptive link text that conveys THIS link\'s purpose/destination from the context — never generic ("click here", "read more").',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in [0,1] that this link text accurately conveys the link\'s purpose, scored against: (a) context sufficiency, (b) specificity to this destination rather than a generic guess, (c) no filler or hedging. Low when the context is thin.',
    },
    rationale: {
      type: 'string',
      description: 'One sentence: what in the context supports this link text (or why you are unsure).',
    },
  },
} as const;

/**
 * JSON schema for the structured sensory-characteristics proposal (WCAG 1.3.3).
 * Mirrors {@link ALT_TEXT_PROPOSAL_SCHEMA}; kept a plain object for the same reason.
 */
const SENSORY_INSTRUCTION_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['instructionText', 'confidence', 'rationale'],
  properties: {
    instructionText: {
      type: 'string',
      description:
        'Reworded instruction that identifies the target by its programmatic name/label — never SOLELY by a sensory cue (shape, color, size, position, sound). Keep any sensory cue only ALONGSIDE a real identifier.',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in [0,1] that the rewrite names the target non-sensorially and preserves the instruction, scored against: (a) context sufficiency to identify the control, (b) a real identifier (label/name) now present, (c) no filler or hedging. Low when the context does not reveal the target\'s name.',
    },
    rationale: {
      type: 'string',
      description: 'One sentence: what in the context names the target (or why you are unsure).',
    },
  },
} as const;

/**
 * JSON schema for the structured headings-and-labels proposal (WCAG 2.4.6).
 * Mirrors {@link ALT_TEXT_PROPOSAL_SCHEMA}; kept a plain object for the same reason.
 */
const DESCRIPTIVE_TEXT_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['descriptiveText', 'confidence', 'rationale'],
  properties: {
    descriptiveText: {
      type: 'string',
      description:
        'Concise heading or label text that states the topic or purpose of the section/control from the context — never generic ("Section", "More", "Info", "Untitled").',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in [0,1] that this heading/label accurately describes the topic or purpose, scored against: (a) context sufficiency, (b) specificity to this section/control rather than a generic guess, (c) no filler or hedging. Low when the context is thin.',
    },
    rationale: {
      type: 'string',
      description: 'One sentence: what in the context supports this heading/label (or why you are unsure).',
    },
  },
} as const;

/**
 * JSON schema for the structured error-suggestion proposal (WCAG 3.3.3).
 * Mirrors {@link DESCRIPTIVE_TEXT_PROPOSAL_SCHEMA}; kept a plain object for the same reason.
 */
const ERROR_SUGGESTION_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['suggestionText', 'confidence', 'rationale'],
  properties: {
    suggestionText: {
      type: 'string',
      description:
        'A concise error message that both names the error AND tells the user how to fix it, phrased as a direct imperative ("Enter an email like name@example.com", "Must be at least 8 characters"). Never a bare identification ("Invalid", "Required", "Error") and never a hedge ("please provide more context").',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in [0,1] that this message states a CORRECT, actionable fix derivable from the context, scored against: (a) whether the context actually reveals the validation rule, (b) specificity of the suggestion, (c) no filler or hedging. Low when the context does not tell you what valid input is.',
    },
    rationale: {
      type: 'string',
      description: 'One sentence: what in the context supports this correction (or why you are unsure).',
    },
  },
} as const;

/**
 * JSON schema for the structured images-of-text proposal (WCAG 1.4.5). Unlike its
 * siblings this is a VISION call — the model also judges `isTextImage` from the
 * pixels. Kept a plain object for the same import-graph reason.
 */
const IMAGE_TEXT_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['isTextImage', 'text', 'confidence', 'rationale'],
  properties: {
    isTextImage: {
      type: 'boolean',
      description:
        'True ONLY if this image is PRIMARILY text rendered as a graphic (a headline, banner, quote, or wordmark that should be real text). False for photos, icons, diagrams, charts, and logos whose text is essential branding.',
    },
    text: {
      type: 'string',
      description:
        'The exact text you read in the image, verbatim. Empty string when isTextImage is false.',
    },
    confidence: {
      type: 'number',
      description:
        'Your confidence in [0,1] that this is an image of text AND that `text` is the faithful transcription, scored against: (a) how clearly the image is text rather than decoration, (b) legibility of the text. Low when you cannot see the pixels or are unsure.',
    },
    rationale: {
      type: 'string',
      description: 'One sentence: why this is (or is not) an image of text.',
    },
  },
} as const;

async function defaultModelFactory(config: AIConfig): Promise<LanguageModel> {
  switch (config.provider) {
    case 'anthropic': {
      const { createAnthropic } = await import('@ai-sdk/anthropic');
      return createAnthropic({ apiKey: config.apiKey })(config.model);
    }
    case 'openai': {
      const { createOpenAI } = await import('@ai-sdk/openai');
      return createOpenAI({ apiKey: config.apiKey })(config.model);
    }
    case 'google': {
      const { createGoogleGenerativeAI } = await import('@ai-sdk/google');
      return createGoogleGenerativeAI({ apiKey: config.apiKey })(config.model);
    }
    default: {
      const exhaustive: never = config.provider;
      throw new Error(`Unsupported AI provider: ${String(exhaustive)}`);
    }
  }
}

async function defaultGenerateText(args: GenerateTextArgs): Promise<{ text: string }> {
  const { generateText } = await import('ai');
  // The structural args line up with the SDK's shape (prompt | messages,
  // maxOutputTokens). Cast at this single boundary rather than depend on the
  // SDK's exported types across the whole module.
  const { text } = await generateText(args as unknown as Parameters<typeof generateText>[0]);
  return { text };
}

async function defaultGenerateObject(args: GenerateObjectArgs): Promise<{ object: unknown }> {
  const { generateObject, jsonSchema } = await import('ai');
  const { model, prompt, messages, maxOutputTokens, schema } = args;
  // Pass `messages` (vision) OR `prompt` (text) — never both; the SDK accepts
  // either alongside `schema`. Cast at this single dynamic-import boundary.
  const { object } = await generateObject({
    model,
    ...(messages ? { messages } : { prompt }),
    maxOutputTokens,
    schema: jsonSchema(schema as Parameters<typeof jsonSchema>[0]),
  } as unknown as Parameters<typeof generateObject>[0]);
  return { object };
}

/**
 * One `AIProvider` for every API-key provider the AI SDK supports. The provider
 * is chosen by {@link AIConfig}, so swapping Claude for OpenAI/Gemini is config,
 * not code. Prompts are identical to the former Claude-only path for benchmark
 * parity.
 */
export class AISDKProvider implements AIProvider {
  private readonly config: AIConfig;
  private readonly generate: GenerateTextFn;
  private readonly generateObj: GenerateObjectFn;
  private readonly makeModel: ModelFactory;
  private model: LanguageModel | null = null;

  constructor(config: AIConfig, deps: AISDKProviderDeps = {}) {
    this.config = config;
    this.generate = deps.generateText ?? defaultGenerateText;
    this.generateObj = deps.generateObject ?? defaultGenerateObject;
    this.makeModel = deps.modelFactory ?? defaultModelFactory;
  }

  available(): boolean {
    return this.config.apiKey.length > 0 && this.config.model.length > 0;
  }

  // Build the model once and reuse it across calls (mirrors the old client cache).
  private async getModel(): Promise<LanguageModel> {
    if (this.model === null) this.model = await this.makeModel(this.config);
    return this.model;
  }

  private async complete(prompt: string, maxOutputTokens: number): Promise<string> {
    const model = await this.getModel();
    const { text } = await this.generate({ model, prompt, maxOutputTokens });
    return text.trim();
  }

  async describeImage(imageBuffer: Buffer, context: string): Promise<string> {
    const model = await this.getModel();
    const { text } = await this.generate({
      model,
      maxOutputTokens: 200,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Write a concise, descriptive alt text for this image. Context: ${context}. Return only the alt text string, no quotes, no explanation.`,
          },
          { type: 'image', image: imageBuffer.toString('base64'), mediaType: 'image/png' },
        ],
      }],
    });
    return text.trim();
  }

  async suggestAltText(context: string): Promise<string> {
    return this.complete(
      `Write concise, descriptive alt text for an image based on the surrounding code and context. Context: ${context}. Return only the alt text string, no quotes, no explanation.`,
      100,
    );
  }

  async rewriteLinkText(current: string, context: string): Promise<string> {
    return this.complete(
      `Rewrite this link text to be descriptive for screen reader users. Current text: "${current}". Context: ${context}. Return only the new link text, no quotes, no explanation.`,
      100,
    );
  }

  async suggestAccessibleName(element: string, context: string): Promise<string> {
    return this.complete(
      `Write a short, descriptive accessible name (for an aria-label) for this UI control, so screen reader users understand its purpose. Element: ${element}. Context: ${context}. Return only the accessible name, no quotes, no explanation.`,
      60,
    );
  }

  async proposeAltText(context: string): Promise<AltTextProposalDraft> {
    const model = await this.getModel();
    const { object } = await this.generateObj({
      model,
      maxOutputTokens: 200,
      schema: ALT_TEXT_PROPOSAL_SCHEMA,
      prompt:
        `Propose alt text for an image, from the surrounding code and context. ` +
        `Score your own confidence honestly: low when the context does not tell you what the image shows. ` +
        `Context: ${context}.`,
    });
    return narrowAltTextProposal(object);
  }

  async proposeLinkName(context: string): Promise<LinkNameProposalDraft> {
    const model = await this.getModel();
    const { object } = await this.generateObj({
      model,
      maxOutputTokens: 200,
      schema: LINK_NAME_PROPOSAL_SCHEMA,
      prompt:
        `Propose descriptive link text for a link whose current text is generic or empty, ` +
        `from the link's href and surrounding code/context. ` +
        `Score your own confidence honestly: low when the context does not tell you where the link goes. ` +
        `Context: ${context}.`,
    });
    return narrowLinkNameProposal(object);
  }

  async proposeLinkOnly(context: string): Promise<LinkOnlyProposalDraft> {
    const model = await this.getModel();
    const { object } = await this.generateObj({
      model,
      maxOutputTokens: 200,
      schema: LINK_NAME_PROPOSAL_SCHEMA,
      prompt:
        `Propose link text for a link whose current text is generic or empty, so the ` +
        `text conveys the link's purpose ON ITS OWN — a user who reads only the link ` +
        `text, with NO surrounding sentence, must understand where it goes (WCAG 2.4.9, ` +
        `Link Purpose Link Only). Use the link's href and surrounding code/context to ` +
        `work out the destination, but write text that stands alone. ` +
        `Score your own confidence honestly: low when the context does not tell you where the link goes. ` +
        `Context: ${context}.`,
    });
    // Structurally identical to a link-name draft ({ linkText, confidence, rationale }).
    return narrowLinkNameProposal(object);
  }

  async proposeSensoryInstruction(context: string): Promise<SensoryInstructionProposalDraft> {
    const model = await this.getModel();
    const { object } = await this.generateObj({
      model,
      maxOutputTokens: 200,
      schema: SENSORY_INSTRUCTION_PROPOSAL_SCHEMA,
      prompt:
        `Rewrite an instruction that currently identifies its target only by a sensory ` +
        `characteristic (shape, color, size, position, or sound), so it names the target by its ` +
        `label/text instead — keep any sensory cue only alongside a real identifier. ` +
        `Score your own confidence honestly: low when the context does not reveal the target's name. ` +
        `Context: ${context}.`,
    });
    return narrowSensoryInstructionProposal(object);
  }

  async proposeImageText(image: ImageInput | null, context: string): Promise<ImageTextProposalDraft> {
    const model = await this.getModel();
    const instruction =
      `Decide whether this image is PRIMARILY text rendered as a graphic (an image of text — ` +
      `a headline, banner, quote, or wordmark that should be real text), and if so, transcribe the text verbatim. ` +
      `Photos, icons, diagrams, charts, and essential logos are NOT images of text. ` +
      `Score your own confidence honestly. Context: ${context}.`;
    // With pixels: a multimodal message so the model can actually read the image.
    // Without pixels (remote/inline markup): a text-only call — the model judges
    // from the surrounding markup and should bias toward isTextImage: false.
    const args = image
      ? {
          model,
          maxOutputTokens: 300,
          schema: IMAGE_TEXT_PROPOSAL_SCHEMA,
          messages: [
            {
              role: 'user' as const,
              content: [
                { type: 'text' as const, text: instruction },
                { type: 'image' as const, image: image.bytes.toString('base64'), mediaType: image.mediaType },
              ],
            },
          ],
        }
      : {
          model,
          maxOutputTokens: 300,
          schema: IMAGE_TEXT_PROPOSAL_SCHEMA,
          prompt:
            instruction +
            ' You cannot see the image pixels here — judge only from the markup/context and be conservative (prefer isTextImage: false unless the markup itself is text, e.g. an inline <svg><text>).',
        };
    const { object } = await this.generateObj(args);
    return narrowImageTextProposal(object);
  }

  async proposeDescriptiveText(context: string): Promise<DescriptiveTextProposalDraft> {
    const model = await this.getModel();
    const { object } = await this.generateObj({
      model,
      maxOutputTokens: 200,
      schema: DESCRIPTIVE_TEXT_PROPOSAL_SCHEMA,
      prompt:
        `Propose a descriptive heading or label for one whose current text is vague ` +
        `("Section", "More", "Info", "Untitled"), from the surrounding code/context, ` +
        `so it states the topic or purpose of the section or control. ` +
        `Score your own confidence honestly: low when the context does not tell you what the section/control is for. ` +
        `Context: ${context}.`,
    });
    return narrowDescriptiveTextProposal(object);
  }

  async proposeErrorSuggestion(context: string): Promise<ErrorSuggestionProposalDraft> {
    const model = await this.getModel();
    const { object } = await this.generateObj({
      model,
      maxOutputTokens: 200,
      schema: ERROR_SUGGESTION_PROPOSAL_SCHEMA,
      prompt:
        `Propose a corrective error message for a form error that currently only ` +
        `IDENTIFIES the problem ("Invalid", "Required", "Error") without suggesting ` +
        `how to fix it. From the surrounding code/context, write a message that states ` +
        `the fix as a direct imperative (e.g. "Enter an email like name@example.com", ` +
        `"Use at least 8 characters"). Do NOT hedge or ask for more context. ` +
        `Score your own confidence honestly: low when the context does not reveal the ` +
        `validation rule. ` +
        `Context: ${context}.`,
    });
    return narrowErrorSuggestionProposal(object);
  }
}

/**
 * Narrow the model's structured headings-and-labels output into a well-typed
 * proposal. Defensive like {@link narrowAltTextProposal}: a bad shape yields an
 * empty/zero proposal the veto floor rejects, never a thrown error.
 */
function narrowDescriptiveTextProposal(object: unknown): DescriptiveTextProposalDraft {
  const o = (object ?? {}) as Record<string, unknown>;
  const descriptiveText = typeof o.descriptiveText === 'string' ? o.descriptiveText : '';
  const rationale = typeof o.rationale === 'string' ? o.rationale : '';
  const confidence = typeof o.confidence === 'number' && Number.isFinite(o.confidence) ? o.confidence : 0;
  return { descriptiveText, confidence, rationale };
}

/**
 * Narrow the model's structured error-suggestion output into a well-typed
 * proposal. Defensive like {@link narrowDescriptiveTextProposal}: a bad shape
 * yields an empty/zero proposal the veto floor rejects, never a thrown error.
 */
function narrowErrorSuggestionProposal(object: unknown): ErrorSuggestionProposalDraft {
  const o = (object ?? {}) as Record<string, unknown>;
  const suggestionText = typeof o.suggestionText === 'string' ? o.suggestionText : '';
  const rationale = typeof o.rationale === 'string' ? o.rationale : '';
  const confidence = typeof o.confidence === 'number' && Number.isFinite(o.confidence) ? o.confidence : 0;
  return { suggestionText, confidence, rationale };
}

/**
 * Narrow the model's structured images-of-text output into a well-typed proposal.
 * Defensive like {@link narrowAltTextProposal}: a bad shape yields a declined
 * (`isTextImage: false`) / empty proposal the veto floor rejects, never a thrown
 * error. A non-boolean `isTextImage` is treated as a decline.
 */
function narrowImageTextProposal(object: unknown): ImageTextProposalDraft {
  const o = (object ?? {}) as Record<string, unknown>;
  const isTextImage = o.isTextImage === true;
  const text = typeof o.text === 'string' ? o.text : '';
  const rationale = typeof o.rationale === 'string' ? o.rationale : '';
  const confidence = typeof o.confidence === 'number' && Number.isFinite(o.confidence) ? o.confidence : 0;
  return { isTextImage, text, confidence, rationale };
}

/**
 * Narrow the model's structured sensory-characteristics output into a well-typed
 * proposal. Defensive like {@link narrowAltTextProposal}: a bad shape yields an
 * empty/zero proposal the veto floor rejects, never a thrown error.
 */
function narrowSensoryInstructionProposal(object: unknown): SensoryInstructionProposalDraft {
  const o = (object ?? {}) as Record<string, unknown>;
  const instructionText = typeof o.instructionText === 'string' ? o.instructionText : '';
  const rationale = typeof o.rationale === 'string' ? o.rationale : '';
  const confidence = typeof o.confidence === 'number' && Number.isFinite(o.confidence) ? o.confidence : 0;
  return { instructionText, confidence, rationale };
}

/**
 * Narrow the model's structured link-purpose output into a well-typed proposal.
 * Defensive like {@link narrowAltTextProposal}: a bad shape yields an empty/zero
 * proposal the veto floor rejects, never a thrown error that loses the batch.
 */
function narrowLinkNameProposal(object: unknown): LinkNameProposalDraft {
  const o = (object ?? {}) as Record<string, unknown>;
  const linkText = typeof o.linkText === 'string' ? o.linkText : '';
  const rationale = typeof o.rationale === 'string' ? o.rationale : '';
  const confidence = typeof o.confidence === 'number' && Number.isFinite(o.confidence) ? o.confidence : 0;
  return { linkText, confidence, rationale };
}

/**
 * Narrow the model's structured output into a well-typed proposal. A model can
 * return junk under structured output (missing/wrong-typed fields); rather than
 * trust it, coerce defensively — a bad shape yields an empty/zero proposal the
 * downstream veto floor rejects, never a thrown error that loses the whole batch.
 */
function narrowAltTextProposal(object: unknown): AltTextProposalDraft {
  const o = (object ?? {}) as Record<string, unknown>;
  const altText = typeof o.altText === 'string' ? o.altText : '';
  const rationale = typeof o.rationale === 'string' ? o.rationale : '';
  const confidence = typeof o.confidence === 'number' && Number.isFinite(o.confidence) ? o.confidence : 0;
  return { altText, confidence, rationale };
}
