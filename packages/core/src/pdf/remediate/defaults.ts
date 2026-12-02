import { PdfRemediatorRegistry } from './remediator.js';
import { PdfTitleRemediator } from './set-title.js';
import { PdfLangRemediator } from './set-lang.js';

/**
 * Registers the deterministic (MIT, free) PDF remediators onto a registry:
 * document title (2.4.2) and language (3.1.1). AI remediators (figure alt text,
 * link purpose) live in `@a11y-fixer/ai` and are registered *before* these when
 * present, so they win `canFix` ties — mirroring `registerCoreFixers`.
 */
export function registerCorePdfRemediators(registry: PdfRemediatorRegistry): void {
  registry.register(new PdfTitleRemediator());
  registry.register(new PdfLangRemediator());
}

/** A registry with only the deterministic core PDF remediators. */
export function buildCorePdfRegistry(): PdfRemediatorRegistry {
  const registry = new PdfRemediatorRegistry();
  registerCorePdfRemediators(registry);
  return registry;
}
