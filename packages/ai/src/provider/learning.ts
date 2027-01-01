import type {
  AltTextProposalDraft,
  LinkNameProposalDraft,
  LinkOnlyProposalDraft,
  SensoryInstructionProposalDraft,
  DescriptiveTextProposalDraft,
  ImageTextProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider, ImageInput } from './index.js';
import {
  buildExamplePreamble,
  methodBucket,
  type ExamplesByBucket,
  type Generation,
} from '../learning/index.js';

/**
 * Wraps an {@link AIProvider} to close the learning loop, with two jobs:
 *
 * 1. **Inject** — prepends this repo's previously accepted values (the house
 *    style) to the `context` argument of each call, as few-shot guidance. This
 *    rides the existing `context` string, so the provider interface is unchanged
 *    and the downstream cache key naturally reflects the active example set.
 * 2. **Observe** — records every generation (method + returned value) so the
 *    caller can correlate them with the fixes that survived the re-scan gate and
 *    persist the survivors as new learning records. Fixers stay oblivious.
 *
 * Wrap order must be `CachingProvider(new LearningProvider(real, examples))`:
 * learning is *inside* caching so the injected examples are part of what gets
 * cached, and a repeated identical request still costs at most one API call.
 */
export class LearningProvider implements AIProvider {
  private readonly generations: Generation[] = [];

  constructor(
    private readonly delegate: AIProvider,
    private readonly examples: ExamplesByBucket = {},
  ) {}

  available(): boolean {
    return this.delegate.available();
  }

  async describeImage(imageBuffer: Buffer, context: string): Promise<string> {
    const value = await this.delegate.describeImage(imageBuffer, this.enrich('alt', context));
    return this.record('describeImage', value);
  }

  async suggestAltText(context: string): Promise<string> {
    const value = await this.delegate.suggestAltText(this.enrich('alt', context));
    return this.record('suggestAltText', value);
  }

  async rewriteLinkText(current: string, context: string): Promise<string> {
    const value = await this.delegate.rewriteLinkText(current, this.enrich('link', context));
    return this.record('rewriteLinkText', value);
  }

  async suggestAccessibleName(element: string, context: string): Promise<string> {
    const value = await this.delegate.suggestAccessibleName(element, this.enrich('name', context));
    return this.record('suggestAccessibleName', value);
  }

  /**
   * Structured alt-text proposal. Enriches context with house-style examples like
   * the string path; the override-metric capture off these proposals is deferred
   * to the Phase 3 approval queue (PR2). Throws if the underlying provider has no
   * structured path (feature-detect with `available()`/presence before calling).
   */
  async proposeAltText(context: string): Promise<AltTextProposalDraft> {
    if (!this.delegate.proposeAltText) {
      throw new Error('LearningProvider: delegate does not support proposeAltText.');
    }
    return this.delegate.proposeAltText(this.enrich('alt', context));
  }

  /**
   * Structured link-purpose proposal (WCAG 2.4.4). Enriches context with the
   * repo's house-style link examples (the `link` bucket, shared with
   * {@link rewriteLinkText}) like the string path. Throws if the underlying
   * provider has no structured path.
   */
  async proposeLinkName(context: string): Promise<LinkNameProposalDraft> {
    if (!this.delegate.proposeLinkName) {
      throw new Error('LearningProvider: delegate does not support proposeLinkName.');
    }
    return this.delegate.proposeLinkName(this.enrich('link', context));
  }

  /**
   * Structured link-purpose (link only, WCAG 2.4.9) proposal. Enriches with the
   * same `link` house-style example bucket as {@link proposeLinkName}. Throws if
   * the underlying provider has no structured path.
   */
  async proposeLinkOnly(context: string): Promise<LinkOnlyProposalDraft> {
    if (!this.delegate.proposeLinkOnly) {
      throw new Error('LearningProvider: delegate does not support proposeLinkOnly.');
    }
    return this.delegate.proposeLinkOnly(this.enrich('link', context));
  }

  /**
   * Structured sensory-characteristics proposal (WCAG 1.3.3). There is no
   * house-style example bucket for instruction rewrites yet, so the context is
   * forwarded unenriched; the proposal still rides the same trust model. Throws
   * if the underlying provider has no structured path.
   */
  async proposeSensoryInstruction(context: string): Promise<SensoryInstructionProposalDraft> {
    if (!this.delegate.proposeSensoryInstruction) {
      throw new Error('LearningProvider: delegate does not support proposeSensoryInstruction.');
    }
    return this.delegate.proposeSensoryInstruction(context);
  }

  /**
   * Structured headings-and-labels proposal (WCAG 2.4.6). There is no house-style
   * example bucket for heading/label rewrites yet, so the context is forwarded
   * unenriched; the proposal still rides the same trust model. Throws if the
   * underlying provider has no structured path.
   */
  async proposeDescriptiveText(context: string): Promise<DescriptiveTextProposalDraft> {
    if (!this.delegate.proposeDescriptiveText) {
      throw new Error('LearningProvider: delegate does not support proposeDescriptiveText.');
    }
    return this.delegate.proposeDescriptiveText(context);
  }

  /**
   * Structured images-of-text proposal (WCAG 1.4.5). Enriches context with the
   * repo's house-style alt examples (the closest bucket for image text). Throws if
   * the underlying provider has no structured path.
   */
  async proposeImageText(image: ImageInput | null, context: string): Promise<ImageTextProposalDraft> {
    if (!this.delegate.proposeImageText) {
      throw new Error('LearningProvider: delegate does not support proposeImageText.');
    }
    return this.delegate.proposeImageText(image, this.enrich('alt', context));
  }

  /** Generations observed so far this run, for correlation with verified fixes. */
  drainGenerations(): Generation[] {
    return this.generations.slice();
  }

  private enrich(bucket: 'alt' | 'link' | 'name', context: string): string {
    const preamble = buildExamplePreamble(bucket, this.examples[bucket]);
    return preamble ? preamble + context : context;
  }

  private record(method: Generation['method'], value: string): string {
    const trimmed = value.trim();
    if (trimmed) this.generations.push({ method, bucket: methodBucket(method), value: trimmed });
    return value;
  }
}
