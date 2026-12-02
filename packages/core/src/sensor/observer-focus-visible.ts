// The focus-visible observer — drives real keyboard Tab navigation in headless
// Chrome and records raw 2.4.7 facts. Reuses the shared puppeteer loader
// (`launchBrowser`), so it adds NO new CI browser dependency. It observes; it
// never judges (focus-visible-judge.ts does) and never signs (the backend does).
//
// This file is THIN browser glue (page.evaluate, launch, Tab loop) and is
// excluded from coverage; the decision logic lives in
// focus-visible-observe-logic.ts and is unit-tested there. The focus pass uses
// REAL `Tab` key presses (not scripted `.focus()`) so `:focus-visible` heuristics
// fire exactly as they would for a keyboard user.
import { launchBrowser } from '../detector/load-puppeteer.js';
import type { DiscoveredRoute } from './route-discovery.js';
import type { FocusStyleProps } from './focus-visible-facts.js';
import {
  buildFocusVisibleFacts,
  type RawFocusTarget,
} from './focus-visible-observe-logic.js';
import type { FocusVisibleFacts } from './focus-visible-facts.js';

/** One observed page: its route flow name and raw focus-visible facts. */
export interface FocusVisibleObservation {
  routeName: string;
  facts: FocusVisibleFacts;
}

export interface RunFocusVisibleSensorOptions {
  baseUrl: string;
  routes: DiscoveredRoute[];
  /** Cap on routes observed per run. */
  maxRoutes?: number;
  /** Cap on Tab presses per page — bounds very long focus orders. */
  maxTabsPerPage?: number;
}

const DEFAULTS = { maxRoutes: 25, maxTabsPerPage: 60 };

/** The computed-style subset we read, as an in-page expression over an element. */
const STYLE_CAPTURE = `(el) => {
  const s = getComputedStyle(el);
  return {
    outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, outlineColor: s.outlineColor,
    boxShadow: s.boxShadow,
    borderTopWidth: s.borderTopWidth, borderTopColor: s.borderTopColor,
    backgroundColor: s.backgroundColor,
  };
}`;

/**
 * Drive the app and observe up to `maxRoutes` pages, returning one observation
 * per page. On each page every keyboard-focusable element is tagged, its
 * unfocused style captured, then real Tab presses walk focus so each element's
 * focused style is captured and compared. Deterministic (sorted routes).
 */
export async function runFocusVisibleSensor(
  opts: RunFocusVisibleSensorOptions,
): Promise<FocusVisibleObservation[]> {
  const cfg = { ...DEFAULTS, ...opts };
  const routes = [...opts.routes].sort((a, b) => a.path.localeCompare(b.path));
  const observations: FocusVisibleObservation[] = [];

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

/** Observe one page's keyboard-focus pass and build its facts. */
async function observePage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  url: string,
  routePath: string,
  maxTabs: number,
): Promise<FocusVisibleFacts> {
  await page.goto(url, { waitUntil: 'networkidle0' });

  // Tag every keyboard-focusable element and capture its unfocused style.
  const baseline: Array<{ idx: number; sig: string; unfocused: FocusStyleProps }> =
    await page.evaluate(`(() => {
      const capture = ${STYLE_CAPTURE};
      const sel = 'a[href], button, input, select, textarea, [tabindex]';
      const isVisible = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
      };
      const sigOf = (el) => {
        const role = el.getAttribute('role') || '';
        const label = el.getAttribute('aria-label') || '';
        const text = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
        return el.tagName + '|' + role + '|' + label + '|' + text;
      };
      const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
        if (el.hasAttribute('disabled')) return false;
        const ti = el.getAttribute('tabindex');
        if (ti !== null && parseInt(ti, 10) < 0) return false;
        return isVisible(el);
      });
      const out = [];
      els.forEach((el, idx) => {
        el.setAttribute('data-a11yfx-fv', String(idx));
        out.push({ idx, sig: sigOf(el), unfocused: capture(el) });
      });
      return out;
    })()`);

  const unfocusedByIdx = new Map(baseline.map(b => [b.idx, b]));
  const focusedByIdx = new Map<number, FocusStyleProps>();

  // Walk focus with real Tab presses; capture the focused element's style each time.
  await page.evaluate(`document.body.focus && document.body.focus()`);
  const limit = Math.min(maxTabs, baseline.length * 2 + 2);
  for (let i = 0; i < limit && focusedByIdx.size < baseline.length; i++) {
    await page.keyboard.press('Tab');
    const hit: { idx: number; focused: FocusStyleProps } | null = await page.evaluate(`(() => {
      const capture = ${STYLE_CAPTURE};
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const attr = el.getAttribute('data-a11yfx-fv');
      if (attr === null) return null;
      return { idx: parseInt(attr, 10), focused: capture(el) };
    })()`);
    if (hit && !focusedByIdx.has(hit.idx)) focusedByIdx.set(hit.idx, hit.focused);
  }

  const targets: RawFocusTarget[] = [];
  for (const [idx, focused] of focusedByIdx) {
    const base = unfocusedByIdx.get(idx);
    if (base) targets.push({ sig: base.sig, unfocused: base.unfocused, focused });
  }

  // Settled when we actually enumerated focusables and reached at least one by
  // keyboard; an empty page or one no Tab ever landed on is not-evaluated.
  const settled = baseline.length > 0 && targets.length > 0;
  return buildFocusVisibleFacts({ routePath, settled, targets });
}
