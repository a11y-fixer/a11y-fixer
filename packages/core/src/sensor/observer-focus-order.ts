// The focus-order observer — drives real keyboard Tab navigation in headless
// Chrome and records raw 2.4.3 facts (each focusable's geometry, in tab order).
// Reuses the shared puppeteer loader (`launchBrowser`), so it adds NO new CI
// browser dependency. It observes; it never judges (focus-order-judge.ts does)
// and never signs (the backend does).
//
// This file is THIN browser glue (page.evaluate, launch, Tab loop) and is
// excluded from coverage; the decision logic lives in focus-order-observe-logic.ts
// and focus-order-facts.ts and is unit-tested there. The focus pass uses REAL
// `Tab` key presses so the recorded sequence is exactly a keyboard user's order.
// A FIXED viewport is set so geometry — and the evidence hash — is deterministic.
import { launchBrowser } from '../detector/load-puppeteer.js';
import type { DiscoveredRoute } from './route-discovery.js';
import { buildFocusOrderFacts, type RawFocusOrderTarget } from './focus-order-observe-logic.js';
import type { FocusOrderFacts } from './focus-order-facts.js';

/** One observed page: its route flow name and raw focus-order facts. */
export interface FocusOrderObservation {
  routeName: string;
  facts: FocusOrderFacts;
}

export interface RunFocusOrderSensorOptions {
  baseUrl: string;
  routes: DiscoveredRoute[];
  /** Cap on routes observed per run. */
  maxRoutes?: number;
  /** Cap on Tab presses per page — bounds very long focus orders. */
  maxTabsPerPage?: number;
}

const DEFAULTS = { maxRoutes: 25, maxTabsPerPage: 60 };
const VIEWPORT = { width: 1280, height: 800 };

/**
 * Drive the app and observe up to `maxRoutes` pages, returning one observation
 * per page. On each page every keyboard-focusable element is tagged, then real
 * Tab presses walk focus so each element's geometry is captured in the exact
 * order focus reaches it. Deterministic (sorted routes, fixed viewport).
 */
export async function runFocusOrderSensor(
  opts: RunFocusOrderSensorOptions,
): Promise<FocusOrderObservation[]> {
  const cfg = { ...DEFAULTS, ...opts };
  const routes = [...opts.routes].sort((a, b) => a.path.localeCompare(b.path));
  const observations: FocusOrderObservation[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const browser: any = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport(VIEWPORT);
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
): Promise<FocusOrderFacts> {
  await page.goto(url, { waitUntil: 'networkidle0' });

  // Tag every keyboard-focusable element so the Tab loop can match activeElement.
  const focusableCount: number = await page.evaluate(`(() => {
    const sel = 'a[href], button, input, select, textarea, [tabindex]';
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
      if (el.hasAttribute('disabled')) return false;
      const ti = el.getAttribute('tabindex');
      if (ti !== null && parseInt(ti, 10) < 0) return false;
      return isVisible(el);
    });
    els.forEach((el, idx) => el.setAttribute('data-a11yfx-fo', String(idx)));
    return els.length;
  })()`);

  // Walk focus with real Tab presses; capture geometry + signature in tab order.
  await page.evaluate(`document.body.focus && document.body.focus()`);
  const seen = new Set<number>();
  const targets: RawFocusOrderTarget[] = [];
  const limit = Math.min(maxTabs, focusableCount * 2 + 2);
  for (let i = 0; i < limit && targets.length < focusableCount; i++) {
    await page.keyboard.press('Tab');
    const hit: { idx: number; raw: RawFocusOrderTarget } | null = await page.evaluate(`(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const attr = el.getAttribute('data-a11yfx-fo');
      if (attr === null) return null;
      const r = el.getBoundingClientRect();
      const role = el.getAttribute('role') || '';
      const label = el.getAttribute('aria-label') || '';
      const text = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      const sig = el.tagName + '|' + role + '|' + label + '|' + text;
      return { idx: parseInt(attr, 10), raw: { sig, x: r.x, y: r.y, width: r.width, height: r.height } };
    })()`);
    if (hit && !seen.has(hit.idx)) {
      seen.add(hit.idx);
      targets.push(hit.raw);
    }
  }

  // Settled when we enumerated focusables and reached at least two by keyboard;
  // a page with fewer than two reachable focusables has no order to assess.
  const settled = focusableCount > 0 && targets.length >= 2;
  return buildFocusOrderFacts({ routePath, settled, targets });
}
