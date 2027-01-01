import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type {
  AltTextProposalDraft,
  LinkNameProposalDraft,
  LinkOnlyProposalDraft,
  SensoryInstructionProposalDraft,
  DescriptiveTextProposalDraft,
  ImageTextProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider, ImageInput } from './index.js';

export interface CachingProviderOptions {
  /**
   * Path to a JSON file used as a persistent cross-run cache. When set, the
   * file is loaded on construction and written back on {@link CachingProvider.save}.
   * When omitted, only the in-memory (per-run) cache is used.
   */
  cacheFile?: string;
}

/**
 * Wraps an {@link AIProvider} with a memoizing cache so identical requests cost
 * at most one API call.
 *
 * Two layers:
 * 1. In-memory promise memoization (always on). The *promise* is cached, so
 *    concurrent identical calls coalesce into a single delegate request.
 * 2. Optional persistent disk cache (when `cacheFile` is set), giving cross-run
 *    savings when paired with a CI cache (e.g. actions/cache).
 *
 * Only successful string results are cached — a thrown error is never memoized,
 * so a transient API failure does not become permanent. `available()` is a
 * pass-through and is never cached.
 */
export class CachingProvider implements AIProvider {
  /** In-flight / resolved promises, keyed by request hash (per-run dedup). */
  private readonly inflight = new Map<string, Promise<string>>();
  /** Resolved values persisted to / loaded from disk. */
  private readonly disk = new Map<string, string>();
  private loaded = false;

  constructor(
    private readonly delegate: AIProvider,
    private readonly options: CachingProviderOptions = {},
  ) {}

  available(): boolean {
    return this.delegate.available();
  }

  describeImage(imageBuffer: Buffer, context: string): Promise<string> {
    const key = this.keyFor('describeImage', imageBuffer, context);
    return this.memoize(key, () => this.delegate.describeImage(imageBuffer, context));
  }

  suggestAltText(context: string): Promise<string> {
    const key = this.keyFor('suggestAltText', context);
    return this.memoize(key, () => this.delegate.suggestAltText(context));
  }

  rewriteLinkText(current: string, context: string): Promise<string> {
    const key = this.keyFor('rewriteLinkText', current, context);
    return this.memoize(key, () => this.delegate.rewriteLinkText(current, context));
  }

  suggestAccessibleName(element: string, context: string): Promise<string> {
    const key = this.keyFor('suggestAccessibleName', element, context);
    return this.memoize(key, () => this.delegate.suggestAccessibleName(element, context));
  }

  /**
   * Structured alt-text proposal — forwarded to the delegate. The memoize layer
   * here is string-only, so this path is NOT cached in PR1 (object caching for
   * proposals is a Phase 3 approval-queue follow-up). Throws if the delegate has
   * no structured path.
   */
  proposeAltText(context: string): Promise<AltTextProposalDraft> {
    if (!this.delegate.proposeAltText) {
      throw new Error('CachingProvider: delegate does not support proposeAltText.');
    }
    return this.delegate.proposeAltText(context);
  }

  /**
   * Structured link-purpose proposal — forwarded to the delegate, string-only
   * memoize does not cache it (same as {@link proposeAltText}). Throws if the
   * delegate has no structured path.
   */
  proposeLinkName(context: string): Promise<LinkNameProposalDraft> {
    if (!this.delegate.proposeLinkName) {
      throw new Error('CachingProvider: delegate does not support proposeLinkName.');
    }
    return this.delegate.proposeLinkName(context);
  }

  /**
   * Structured link-purpose (link only, 2.4.9) proposal — forwarded to the
   * delegate, string-only memoize does not cache it (same as {@link proposeAltText}).
   * Throws if the delegate has no structured path.
   */
  proposeLinkOnly(context: string): Promise<LinkOnlyProposalDraft> {
    if (!this.delegate.proposeLinkOnly) {
      throw new Error('CachingProvider: delegate does not support proposeLinkOnly.');
    }
    return this.delegate.proposeLinkOnly(context);
  }

  /**
   * Structured sensory-characteristics proposal — forwarded to the delegate,
   * string-only memoize does not cache it (same as {@link proposeAltText}).
   * Throws if the delegate has no structured path.
   */
  proposeSensoryInstruction(context: string): Promise<SensoryInstructionProposalDraft> {
    if (!this.delegate.proposeSensoryInstruction) {
      throw new Error('CachingProvider: delegate does not support proposeSensoryInstruction.');
    }
    return this.delegate.proposeSensoryInstruction(context);
  }

  /**
   * Structured headings-and-labels proposal — forwarded to the delegate,
   * string-only memoize does not cache it (same as {@link proposeAltText}).
   * Throws if the delegate has no structured path.
   */
  proposeDescriptiveText(context: string): Promise<DescriptiveTextProposalDraft> {
    if (!this.delegate.proposeDescriptiveText) {
      throw new Error('CachingProvider: delegate does not support proposeDescriptiveText.');
    }
    return this.delegate.proposeDescriptiveText(context);
  }

  /**
   * Structured images-of-text proposal (WCAG 1.4.5) — forwarded to the delegate.
   * The string-only memoize does not cache object proposals (same as
   * {@link proposeAltText}). Throws if the delegate has no structured path.
   */
  proposeImageText(image: ImageInput | null, context: string): Promise<ImageTextProposalDraft> {
    if (!this.delegate.proposeImageText) {
      throw new Error('CachingProvider: delegate does not support proposeImageText.');
    }
    return this.delegate.proposeImageText(image, context);
  }

  /**
   * Flushes the in-memory cache to the configured `cacheFile` (no-op when no
   * file is configured). Failures are logged and swallowed — persistence is an
   * optimization and must never fail a run.
   */
  async save(): Promise<void> {
    if (!this.options.cacheFile) return;
    try {
      const obj: Record<string, string> = {};
      for (const [k, v] of this.disk) obj[k] = v;
      await writeFile(this.options.cacheFile, JSON.stringify(obj), 'utf8');
    } catch (err) {
      console.warn(`a11y-fixer: could not write AI cache file: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Lazily loads the disk cache the first time it is needed. */
  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.options.cacheFile) return;
    try {
      const raw = await readFile(this.options.cacheFile, 'utf8');
      const obj = JSON.parse(raw) as Record<string, unknown>;
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') this.disk.set(k, v);
      }
    } catch {
      // Missing or corrupt cache file: start cold, don't fail the run.
    }
  }

  private memoize(key: string, call: () => Promise<string>): Promise<string> {
    const existing = this.inflight.get(key);
    if (existing) return existing;

    const promise = (async () => {
      await this.ensureLoaded();
      const cached = this.disk.get(key);
      if (cached !== undefined) return cached;

      const value = await call();
      this.disk.set(key, value);
      return value;
    })();

    // Cache the promise for dedup, but drop it on failure so errors aren't
    // memoized and a later call can retry.
    this.inflight.set(key, promise);
    promise.catch(() => this.inflight.delete(key));
    return promise;
  }

  private keyFor(method: string, ...args: (string | Buffer)[]): string {
    const hash = createHash('sha256');
    hash.update(method);
    for (const arg of args) {
      hash.update('\0');
      hash.update(arg);
    }
    return hash.digest('hex');
  }
}
