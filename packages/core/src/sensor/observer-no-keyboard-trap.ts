// The no-keyboard-trap observer — drives real keyboard Tab navigation in headless
// Chrome and records a raw 2.1.2 Tab walk. Reuses the shared puppeteer loader
// (`launchBrowser`), so it adds NO new CI browser dependency. It observes; it
// never judges (no-keyboard-trap-judge.ts does) and never signs (the backend does).
//
// This file is THIN browser glue (page.evaluate, launch, Tab loop, escape probes)
// and is excluded from coverage; the decision logic lives in
// no-keyboard-trap-observe-logic.ts and is unit-tested there. The focus walk uses
// REAL `Tab`/`Shift+Tab`/`Escape` key presses (not scripted `.focus()`) so the
// browser's keyboard-trap behaviour fires exactly as it would for a keyboard user.
import { launchBrowser } from '../detector/load-puppeteer.js';
import type { DiscoveredRoute } from './route-discovery.js';
import type { KeyboardTrapFacts } from './no-keyboard-trap-facts.js';
import {
  buildKeyboardTrapFacts,
  detectConfinedCycle,
  type RawKeyboardTrapObservation,
} from './no-keyboard-trap-observe-logic.js';

/** One observed page: its route flow name and raw keyboard-trap facts. */
export interface KeyboardTrapObservation {
  routeName: string;
  facts: KeyboardTrapFacts;
}

export interface RunKeyboardTrapSensorOptions {
  baseUrl: string;
  routes: DiscoveredRoute[];
  /** Cap on routes observed per run. */
  maxRoutes?: number;
  /** Cap on Tab presses per page — bounds very long focus orders. */
  maxTabsPerPage?: number;
}

const DEFAULTS = { maxRoutes: 25, maxTabsPerPage: 80 };

/** Tag every keyboard-focusable element and return its index + structural signature. */
const TAG_FOCUSABLES = `(() => {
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
    el.setAttribute('data-a11yfx-kt', String(idx));
    out.push({ idx, sig: sigOf(el) });
  });
  return out;
})()`;

/** Read the tagged index of the currently-focused element, or null for body/untagged. */
const READ_ACTIVE_IDX = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const attr = el.getAttribute('data-a11yfx-kt');
  return attr === null ? null : parseInt(attr, 10);
})()`;

/**
 * Drive the app and observe up to `maxRoutes` pages, returning one observation per
 * page. Each page's focusables are tagged, then real Tab presses walk focus and
 * the visited order is recorded; if focus is confined to a proper subset, Shift+Tab
 * and Escape are probed to see whether a keyboard escape exists. Deterministic
 * (sorted routes).
 */
export async function runKeyboardTrapSensor(
  opts: RunKeyboardTrapSensorOptions,
): Promise<KeyboardTrapObservation[]> {
  const cfg = { ...DEFAULTS, ...opts };
  const routes = [...opts.routes].sort((a, b) => a.path.localeCompare(b.path));
  const observations: KeyboardTrapObservation[] = [];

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

/** Observe one page's keyboard-trap pass and build its facts. */
async function observePage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  url: string,
  routePath: string,
  maxTabs: number,
): Promise<KeyboardTrapFacts> {
  await page.goto(url, { waitUntil: 'networkidle0' });

  const baseline: Array<{ idx: number; sig: string }> = await page.evaluate(TAG_FOCUSABLES);
  const sigByIdx = new Map(baseline.map(b => [b.idx, b.sig]));
  const focusableSigs = baseline.map(b => b.sig);

  // Forward Tab walk, recording the visited tagged index each press.
  await page.evaluate(`document.body.focus && document.body.focus()`);
  const limit = Math.min(maxTabs, baseline.length * 3 + 4);
  const visitedIdx: number[] = [];
  const visitedSet = new Set<number>();
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const idx: number | null = await page.evaluate(READ_ACTIVE_IDX);
    if (idx !== null) {
      visitedIdx.push(idx);
      visitedSet.add(idx);
      // Reached every focusable: focus is free, stop early (clean traversal).
      if (visitedSet.size >= baseline.length) break;
    }
  }

  const visitedSigs = visitedIdx.map(idx => sigByIdx.get(idx) ?? '').filter(s => s !== '');
  const settled = baseline.length > 0 && visitedSigs.length > 0;

  // Only probe escapes when the pure logic says focus was confined to a subset.
  let shiftTabEscaped = false;
  let escapeKeyEscaped = false;
  if (settled && detectConfinedCycle(visitedSigs, focusableSigs) !== null) {
    shiftTabEscaped = await probeEscape(page, visitedSet, 'Shift+Tab');
    escapeKeyEscaped = await probeEscape(page, visitedSet, 'Escape');
  }

  const raw: RawKeyboardTrapObservation = {
    routePath,
    settled,
    focusableSigs,
    visitedSigs,
    shiftTabEscaped,
    escapeKeyEscaped,
  };
  return buildKeyboardTrapFacts(raw);
}

/**
 * From inside the confined subset, press `key` and report whether focus landed
 * OUTSIDE the subset (a working keyboard escape). Best-effort: first re-enter the
 * subset with forward Tab presses so the key is pressed from a trapped element.
 */
async function probeEscape(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  subset: Set<number>,
  key: 'Shift+Tab' | 'Escape',
): Promise<boolean> {
  // Re-establish focus on a subset element (bounded re-entry walk).
  for (let i = 0; i < subset.size + 2; i++) {
    const idx: number | null = await page.evaluate(READ_ACTIVE_IDX);
    if (idx !== null && subset.has(idx)) break;
    await page.keyboard.press('Tab');
  }
  const inside: number | null = await page.evaluate(READ_ACTIVE_IDX);
  if (inside === null || !subset.has(inside)) return false; // couldn't get inside: inconclusive

  await page.keyboard.press(key);
  const after: number | null = await page.evaluate(READ_ACTIVE_IDX);
  // Escaped when focus left the confined subset (incl. body/untagged → null).
  return after === null || !subset.has(after);
}
