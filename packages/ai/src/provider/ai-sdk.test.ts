import { describe, it, expect, vi } from 'vitest';
import {
  AISDKProvider,
  type AIConfig,
  type GenerateObjectArgs,
  type GenerateTextArgs,
} from './ai-sdk.js';

const cfg = (over: Partial<AIConfig> = {}): AIConfig => ({
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'test-key',
  ...over,
});

// A fake model instance the factory hands back; identity is all we assert on.
const FAKE_MODEL = { id: 'fake-model' };

describe('AISDKProvider', () => {
  it('available() is false with an empty key', () => {
    expect(new AISDKProvider(cfg({ apiKey: '' })).available()).toBe(false);
  });

  it('available() is false with an empty model', () => {
    expect(new AISDKProvider(cfg({ model: '' })).available()).toBe(false);
  });

  it('available() is true with key and model', () => {
    expect(new AISDKProvider(cfg()).available()).toBe(true);
  });

  it('builds the model from config and passes it to generateText', async () => {
    const modelFactory = vi.fn(async () => FAKE_MODEL);
    const generateText = vi.fn(async (_a: GenerateTextArgs) => ({ text: 'ok' }));
    const provider = new AISDKProvider(cfg({ provider: 'anthropic', model: 'claude-haiku-4-5' }), {
      modelFactory,
      generateText,
    });

    await provider.suggestAltText('header');

    expect(modelFactory).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'anthropic', model: 'claude-haiku-4-5', apiKey: 'test-key' }),
    );
    expect(generateText.mock.calls[0][0].model).toBe(FAKE_MODEL);
  });

  it('suggestAltText uses a prompt + maxOutputTokens and trims the result', async () => {
    const generateText = vi.fn(async (_a: GenerateTextArgs) => ({ text: '  Company logo  ' }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateText });

    expect(await provider.suggestAltText('header')).toBe('Company logo');
    const args = generateText.mock.calls[0][0];
    expect(args.prompt).toContain('Context: header');
    expect(args.maxOutputTokens).toBe(100);
    expect(args.messages).toBeUndefined();
  });

  it('rewriteLinkText and suggestAccessibleName trim and map tokens', async () => {
    const generateText = vi
      .fn()
      .mockResolvedValueOnce({ text: ' View pricing ' })
      .mockResolvedValueOnce({ text: ' Close dialog ' });
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateText });

    expect(await provider.rewriteLinkText('click here', 'pricing')).toBe('View pricing');
    expect(await provider.suggestAccessibleName('<button>', 'modal')).toBe('Close dialog');
    expect(generateText.mock.calls[0][0].maxOutputTokens).toBe(100);
    expect(generateText.mock.calls[1][0].maxOutputTokens).toBe(60);
  });

  it('describeImage sends an AI-SDK image part (base64 + mediaType) with the text', async () => {
    const generateText = vi.fn(async (_a: GenerateTextArgs) => ({ text: ' A red dial ' }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateText });

    const alt = await provider.describeImage(Buffer.from('PNGDATA'), 'a thermostat');

    expect(alt).toBe('A red dial');
    const args = generateText.mock.calls[0][0];
    expect(args.maxOutputTokens).toBe(200);
    const content = args.messages![0].content as Array<Record<string, unknown>>;
    const imagePart = content.find((p) => p.type === 'image')!;
    expect(imagePart.image).toBe(Buffer.from('PNGDATA').toString('base64'));
    expect(imagePart.mediaType).toBe('image/png');
    const textPart = content.find((p) => p.type === 'text')!;
    expect(textPart.text).toContain('Context: a thermostat');
  });

  it('builds the model once and reuses it across calls', async () => {
    const modelFactory = vi.fn(async () => FAKE_MODEL);
    const generateText = vi.fn(async () => ({ text: 'x' }));
    const provider = new AISDKProvider(cfg(), { modelFactory, generateText });

    await provider.suggestAltText('a');
    await provider.suggestAltText('b');

    expect(modelFactory).toHaveBeenCalledTimes(1);
  });

  it('proposeAltText returns the structured {altText, confidence, rationale} via generateObject', async () => {
    const generateObject = vi.fn(async (_a: GenerateObjectArgs) => ({
      object: { altText: 'A model wearing the jacket', confidence: 0.82, rationale: 'The surrounding section is a product listing.' },
    }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    const proposal = await provider.proposeAltText('<section class="product"><img src="m.jpg"></section>');

    expect(proposal).toEqual({
      altText: 'A model wearing the jacket',
      confidence: 0.82,
      rationale: 'The surrounding section is a product listing.',
    });
    const args = generateObject.mock.calls[0][0];
    expect(args.model).toBe(FAKE_MODEL);
    expect(args.maxOutputTokens).toBe(200);
    expect(args.prompt).toContain('Context: <section');
    // A plain JSON schema is passed (not a zod schema), keeping the SDK out of the test graph.
    expect((args.schema as { required: string[] }).required).toEqual(['altText', 'confidence', 'rationale']);
  });

  it('proposeAltText defensively coerces a malformed model object to a veto-able proposal', async () => {
    const generateObject = vi.fn(async () => ({ object: { altText: 123, confidence: 'high' } }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    expect(await provider.proposeAltText('ctx')).toEqual({ altText: '', confidence: 0, rationale: '' });
  });

  it('proposeLinkName returns the structured {linkText, confidence, rationale} via generateObject', async () => {
    const generateObject = vi.fn(async (_a: GenerateObjectArgs) => ({
      object: { linkText: 'See Enterprise pricing', confidence: 0.78, rationale: 'The nav is about pricing.' },
    }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    const proposal = await provider.proposeLinkName('<nav><a href="/pricing">read more</a></nav>');

    expect(proposal).toEqual({
      linkText: 'See Enterprise pricing',
      confidence: 0.78,
      rationale: 'The nav is about pricing.',
    });
    const args = generateObject.mock.calls[0][0];
    expect(args.model).toBe(FAKE_MODEL);
    expect(args.maxOutputTokens).toBe(200);
    expect(args.prompt).toContain('Context: <nav>');
    expect((args.schema as { required: string[] }).required).toEqual(['linkText', 'confidence', 'rationale']);
  });

  it('proposeLinkName defensively coerces a malformed model object to a veto-able proposal', async () => {
    const generateObject = vi.fn(async () => ({ object: { linkText: 42, confidence: null } }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    expect(await provider.proposeLinkName('ctx')).toEqual({ linkText: '', confidence: 0, rationale: '' });
  });

  it('proposeDescriptiveText returns the structured {descriptiveText, confidence, rationale} via generateObject', async () => {
    const generateObject = vi.fn(async (_a: GenerateObjectArgs) => ({
      object: { descriptiveText: 'Pricing plans', confidence: 0.72, rationale: 'The section lists pricing tiers.' },
    }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    const proposal = await provider.proposeDescriptiveText('<section><h2>Section</h2>…pricing…</section>');

    expect(proposal).toEqual({
      descriptiveText: 'Pricing plans',
      confidence: 0.72,
      rationale: 'The section lists pricing tiers.',
    });
    const args = generateObject.mock.calls[0][0];
    expect(args.model).toBe(FAKE_MODEL);
    expect(args.maxOutputTokens).toBe(200);
    expect(args.prompt).toContain('Context: <section>');
    expect((args.schema as { required: string[] }).required).toEqual(['descriptiveText', 'confidence', 'rationale']);
  });

  it('proposeDescriptiveText defensively coerces a malformed model object to a veto-able proposal', async () => {
    const generateObject = vi.fn(async () => ({ object: { descriptiveText: 99, confidence: 'x' } }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    expect(await provider.proposeDescriptiveText('ctx')).toEqual({ descriptiveText: '', confidence: 0, rationale: '' });
  });

  it('proposeErrorSuggestion returns the structured {suggestionText, confidence, rationale} via generateObject', async () => {
    const generateObject = vi.fn(async (_a: GenerateObjectArgs) => ({
      object: {
        suggestionText: 'Enter an email like name@example.com',
        confidence: 0.7,
        rationale: 'The field is an email input.',
      },
    }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    const proposal = await provider.proposeErrorSuggestion('<input type="email" /><span role="alert">Invalid</span>');

    expect(proposal).toEqual({
      suggestionText: 'Enter an email like name@example.com',
      confidence: 0.7,
      rationale: 'The field is an email input.',
    });
    const args = generateObject.mock.calls[0][0];
    expect(args.model).toBe(FAKE_MODEL);
    expect(args.maxOutputTokens).toBe(200);
    expect(args.prompt).toContain('Context: <input');
    expect((args.schema as { required: string[] }).required).toEqual(['suggestionText', 'confidence', 'rationale']);
  });

  it('proposeErrorSuggestion defensively coerces a malformed model object to a veto-able proposal', async () => {
    const generateObject = vi.fn(async () => ({ object: { suggestionText: 42, confidence: 'x' } }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    expect(await provider.proposeErrorSuggestion('ctx')).toEqual({ suggestionText: '', confidence: 0, rationale: '' });
  });

  it('proposeImageText sends a multimodal image part and returns the structured proposal', async () => {
    const generateObject = vi.fn(async (_a: GenerateObjectArgs) => ({
      object: { isTextImage: true, text: 'Summer Sale', confidence: 0.77, rationale: 'stylized headline' },
    }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    const proposal = await provider.proposeImageText(
      { bytes: Buffer.from('PNGDATA'), mediaType: 'image/png' },
      '<img src="summer-banner.png">',
    );

    expect(proposal).toEqual({ isTextImage: true, text: 'Summer Sale', confidence: 0.77, rationale: 'stylized headline' });
    const args = generateObject.mock.calls[0][0];
    expect(args.prompt).toBeUndefined();
    const content = args.messages![0].content as Array<Record<string, unknown>>;
    const image = content.find(p => p.type === 'image')!;
    expect(image.mediaType).toBe('image/png');
    expect(image.image).toBe(Buffer.from('PNGDATA').toString('base64'));
    expect((args.schema as { required: string[] }).required).toEqual(['isTextImage', 'text', 'confidence', 'rationale']);
  });

  it('proposeImageText with no pixels uses a text-only prompt (no image part)', async () => {
    const generateObject = vi.fn(async (_a: GenerateObjectArgs) => ({
      object: { isTextImage: false, text: '', confidence: 0, rationale: 'cannot see pixels' },
    }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    const proposal = await provider.proposeImageText(null, '<svg><text>Logo</text></svg>');

    expect(proposal.isTextImage).toBe(false);
    const args = generateObject.mock.calls[0][0];
    expect(args.messages).toBeUndefined();
    expect(args.prompt).toContain('cannot see the image pixels');
  });

  it('proposeImageText defensively coerces a malformed model object to a declined proposal', async () => {
    const generateObject = vi.fn(async () => ({ object: { isTextImage: 'yes', text: 42, confidence: null } }));
    const provider = new AISDKProvider(cfg(), { modelFactory: async () => FAKE_MODEL, generateObject });

    expect(await provider.proposeImageText(null, 'ctx')).toEqual({
      isTextImage: false,
      text: '',
      confidence: 0,
      rationale: '',
    });
  });
});
