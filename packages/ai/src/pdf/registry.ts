import { PdfRemediatorRegistry, registerCorePdfRemediators } from '@a11y-fixer/core/pdf';
import type { AIProvider } from '../provider/index.js';
import {
  PdfFigureAltRemediator,
  PdfLinkNameRemediator,
} from './remediators.js';
import type { PdfProposalOptions } from './proposals.js';

/**
 * Build the full PDF remediator registry: AI figure-alt (1.1.1) and link-name
 * (2.4.4) remediators registered FIRST so they win `canFix` over any future
 * deterministic fallback, then the deterministic core remediators (title 2.4.2,
 * language 3.1.1). Mirrors `buildFullRegistry` for the text path. The CLI uses
 * this when an AI key is supplied; without one it stays on `buildCorePdfRegistry`.
 */
export function buildFullPdfRegistry(
  provider: AIProvider,
  opts: PdfProposalOptions = {},
): PdfRemediatorRegistry {
  const registry = new PdfRemediatorRegistry();
  registry.register(new PdfFigureAltRemediator(provider, opts));
  registry.register(new PdfLinkNameRemediator(provider, opts));
  registerCorePdfRemediators(registry);
  return registry;
}
