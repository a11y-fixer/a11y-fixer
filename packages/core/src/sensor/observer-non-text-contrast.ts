// The non-text-contrast observer — reads computed styles in headless Chrome and
// records raw 1.4.11 facts for a page's UI components, focus indicators, and
// graphical objects. Reuses the shared puppeteer loader (`launchBrowser`), so it
// adds NO new CI browser dependency. It observes; it never judges
// (non-text-contrast-judge.ts does) and never signs (the backend does).
//
// This file is THIN browser glue (page.evaluate, launch, Tab loop) and is
// excluded from coverage; the measurement logic (color parsing, ratio, pass/fail
// per element) lives in non-text-contrast-observe-logic.ts and is unit-tested
// there. Focus indicators are reached with REAL `Tab` key presses (not scripted
// `.focus()`) so `:focus-visible` styling fires exactly as it would for a
// keyboard user. Only confidently-measured elements become targets — the in-page
// capture returns color strings and the pure logic drops the unmeasurable ones.
import { launchBrowser } from '../detector/load-puppeteer.js';
import type { DiscoveredRoute } from './route-discovery.js';
import {
  buildNonTextContrastFacts,
  type RawNonTextTarget,
} from './non-text-contrast-observe-logic.js';
import type { NonTextContrastFacts } from './non-text-contrast-facts.js';

/** One observed page: its route flow name and raw non-text-contrast facts. */
export interface NonTextContrastObservation {
  routeName: string;
  facts: NonTextContrastFacts;
}

export interface RunNonTextContrastSensorOptions {
  baseUrl: string;
  routes: DiscoveredRoute[];
  /** Cap on routes observed per run. */
  maxRoutes?: number;
  /** Cap on Tab presses per page — bounds very long focus orders. */
  maxTabsPerPage?: number;
}

const DEFAULTS = { maxRoutes: 25, maxTabsPerPage: 60 };

// Shared in-page helpers: the nearest ancestor's opaque background color (the
// "adjacent" color a boundary must contrast against), defaulting to the body /
// white when nothing opaque is found; and a PII-safe structural signature.
const PAGE_HELPERS = `
  const isOpaqueBg = (c) => c && c !== 'transparent' && !/rgba?\\([^)]*,\\s*0(\\.0+)?\\s*\\)$/.test(c) && !/\\/\\s*0(\\.0+)?\\s*\\)$/.test(c);
  const adjacentBg = (el) => {
    let node = el.parentElement;
    while (node) {
      const c = getComputedStyle(node).backgroundColor;
      if (isOpaqueBg(c)) return c;
      node = node.parentElement;
    }
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    return isOpaqueBg(bodyBg) ? bodyBg : 'rgb(255, 255, 255)';
  };
  const sigOf = (el) => {
    const role = el.getAttribute('role') || '';
    const label = el.getAttribute('aria-label') || '';
    const text = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    return el.tagName + '|' + role + '|' + label + '|' + text;
  };
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
`;

/**
 * Drive the app and observe up to `maxRoutes` pages, returning one observation
 * per page. Deterministic (sorted routes).
 */
export async function runNonTextContrastSensor(
  opts: RunNonTextContrastSensorOptions,
): Promise<NonTextContrastObservation[]> {
  const cfg = { ...DEFAULTS, ...opts };
  const routes = [...opts.routes].sort((a, b) => a.path.localeCompare(b.path));
  const observations: NonTextContrastObservation[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const browser: any = await launchBrowser();
  try {
    const page = await browser.newPage();
    for (const route of routes) {
      if (observations.length >= cfg.maxRoutes) break;
      const url = new URL(route.path, opts.baseUrl).href;
      try {
        const facts = await observePage(page, url, route.path, cfg.maxTabsPerPage);
        observations.push({ routeName: route.path, facts });
      } catch {
        // Page failed to load/observe: skip, never a fabricated verdict.
      }
    }
    return observations;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** Observe one page's non-text contrast and build its facts. */
async function observePage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  url: string,
  routePath: string,
  maxTabs: number,
): Promise<NonTextContrastFacts> {
  await page.goto(url, { waitUntil: 'networkidle0' });

  // Static pass: UI component boundaries + graphical objects.
  const statics: RawNonTextTarget[] = await page.evaluate(`(() => {
    ${PAGE_HELPERS}
    const out = [];
    // UI components: a visible border contrasts against the adjacent background;
    // a borderless solid control contrasts via its own background.
    const controls = Array.from(document.querySelectorAll(
      'button, input, select, textarea, [role=button], [role=checkbox], [role=switch], [role=radio]'
    )).filter(isVisible);
    for (const el of controls) {
      const s = getComputedStyle(el);
      const hasBorder = s.borderTopStyle !== 'none' && s.borderTopStyle !== 'hidden' && parseFloat(s.borderTopWidth || '0') > 0;
      if (hasBorder) {
        out.push({ sig: sigOf(el), kind: 'control', foreground: s.borderTopColor, adjacent: adjacentBg(el) });
      } else {
        out.push({ sig: sigOf(el), kind: 'control', foreground: s.backgroundColor, adjacent: adjacentBg(el) });
      }
    }
    // Graphical objects: SVG fill/stroke and role=img. Gradient/image fills parse
    // to a non-color and are dropped by the pure logic (never a guessed fail).
    const graphics = Array.from(document.querySelectorAll('svg, [role=img]')).filter(isVisible);
    for (const el of graphics) {
      const s = getComputedStyle(el);
      const fg = s.fill && s.fill !== 'none' ? s.fill : s.stroke && s.stroke !== 'none' ? s.stroke : s.color;
      out.push({ sig: sigOf(el), kind: 'graphical', foreground: fg, adjacent: adjacentBg(el) });
    }
    return out;
  })()`);

  // Focus-indicator pass: Tab through focusables and measure the focus outline
  // against the adjacent background. Reuses the focus-visible selector.
  const focusTargets: RawNonTextTarget[] = [];
  const focusableCount: number = await page.evaluate(`(() => {
    ${PAGE_HELPERS}
    const sel = 'a[href], button, input, select, textarea, [tabindex]';
    const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
      if (el.hasAttribute('disabled')) return false;
      const ti = el.getAttribute('tabindex');
      if (ti !== null && parseInt(ti, 10) < 0) return false;
      return isVisible(el);
    });
    els.forEach((el, idx) => el.setAttribute('data-a11yfx-ntc', String(idx)));
    return els.length;
  })()`);

  await page.evaluate(`document.body.focus && document.body.focus()`);
  const seen = new Set<number>();
  const limit = Math.min(maxTabs, focusableCount * 2 + 2);
  for (let i = 0; i < limit && seen.size < focusableCount; i++) {
    await page.keyboard.press('Tab');
    const hit: { idx: number; sig: string; foreground: string; adjacent: string } | null =
      await page.evaluate(`(() => {
        ${PAGE_HELPERS}
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const attr = el.getAttribute('data-a11yfx-ntc');
        if (attr === null) return null;
        const s = getComputedStyle(el);
        const hasOutline = s.outlineStyle !== 'none' && s.outlineStyle !== '' && parseFloat(s.outlineWidth || '0') > 0;
        // No measurable outline color ⇒ nothing to measure here (box-shadow and
        // ring indicators are out of scope; 2.4.7 covers indicator PRESENCE).
        if (!hasOutline) return { idx: parseInt(attr, 10), sig: '', foreground: '', adjacent: '' };
        return { idx: parseInt(attr, 10), sig: sigOf(el), foreground: s.outlineColor, adjacent: adjacentBg(el) };
      })()`);
    if (hit && !seen.has(hit.idx)) {
      seen.add(hit.idx);
      if (hit.sig) {
        focusTargets.push({ sig: hit.sig, kind: 'focus-indicator', foreground: hit.foreground, adjacent: hit.adjacent });
      }
    }
  }

  const raw = [...statics, ...focusTargets];
  // Settled when the page was observed and offered something to measure; a page
  // with no controls, graphics, or focusables is not-evaluated (A4).
  const settled = statics.length > 0 || focusableCount > 0;
  return buildNonTextContrastFacts({ routePath, settled, targets: raw });
}
