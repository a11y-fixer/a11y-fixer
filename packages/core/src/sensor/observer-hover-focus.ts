// The hover/focus observer — drives real pointer-hover and keyboard-focus in
// headless Chrome and records a raw 1.4.13 observation per trigger that reveals
// content. Reuses the shared puppeteer loader (`launchBrowser`), so it adds NO
// new CI browser dependency. It observes; it never judges
// (hover-focus-judge.ts does) and never signs (the backend does).
//
// This file is THIN browser glue (launch, goto, mouse/keyboard, visibility
// snapshots) and is excluded from coverage; the decision logic (what a revealed
// target's facts are) lives in hover-focus-observe-logic.ts and is unit-tested
// there.
//
// How a trigger is probed, per candidate (reset to a neutral state between
// candidates so one tooltip can't leak into the next):
//   1. snapshot the set of visible elements (baseline);
//   2. REVEAL — hover the trigger (mouse move to its centre); if nothing new
//      appears and the trigger is focusable, try keyboard focus instead. The
//      newly-visible elements are the "revealed content". A trigger that reveals
//      nothing is not in scope for 1.4.13 and is dropped;
//   3. PERSISTENT — keep the hover/focus, wait a bounded window; the revealed
//      content must still be visible (not auto-dismissed on a timer);
//   4. HOVERABLE — move the pointer onto the revealed content; it must stay
//      visible (the user can reach it);
//   5. DISMISSABLE — press Escape (pointer/focus unmoved from the content); the
//      revealed content must disappear.
import { launchBrowser } from '../detector/load-puppeteer.js';
import type { DiscoveredRoute } from './route-discovery.js';
import {
  buildHoverFocusFacts,
  type RawHoverTarget,
} from './hover-focus-observe-logic.js';
import type { HoverFocusFacts } from './hover-focus-facts.js';

/** One observed page: its route flow name and raw hover/focus facts. */
export interface HoverFocusObservation {
  routeName: string;
  facts: HoverFocusFacts;
}

export interface RunHoverFocusSensorOptions {
  baseUrl: string;
  routes: DiscoveredRoute[];
  /** Cap on routes observed per run. */
  maxRoutes?: number;
  /** Cap on candidate triggers probed per page. */
  maxTriggersPerPage?: number;
}

const DEFAULTS = { maxRoutes: 25, maxTriggersPerPage: 40 };

/** Settle window (ms) for content to appear/disappear after an action. */
const SETTLE_MS = 200;
/** Persistence window (ms): content must survive this with hover/focus held. */
const PERSIST_MS = 600;

/** Tag every element with a stable node index and collect candidate triggers. */
const TAG_SCRIPT = `(() => {
  const all = Array.from(document.querySelectorAll('*'));
  all.forEach((el, i) => el.setAttribute('data-a11yfx-hfnode', String(i)));

  const sigOf = (el) => {
    const role = el.getAttribute('role') || '';
    const label = el.getAttribute('aria-label') || '';
    const title = el.getAttribute('title') || '';
    const name = el.getAttribute('name') || '';
    return el.tagName + '|' + role + '|' + label + '|' + title + '|' + name;
  };
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const focusableSel = 'a[href], button, input, select, textarea, [tabindex]';
  const triggerExtra = '[title], [aria-describedby], [data-tooltip], [aria-haspopup], [aria-expanded]';
  const set = new Set();
  document.querySelectorAll(focusableSel + ', ' + triggerExtra).forEach((el) => set.add(el));

  const out = [];
  Array.from(set).forEach((el) => {
    if (el.hasAttribute('disabled')) return;
    const ti = el.getAttribute('tabindex');
    const focusable = el.matches(focusableSel) && !(ti !== null && parseInt(ti, 10) < 0);
    if (!isVisible(el)) return;
    out.push({ node: parseInt(el.getAttribute('data-a11yfx-hfnode'), 10), sig: sigOf(el), focusable });
  });
  // Deterministic order by node index so observation order can't vary.
  out.sort((a, b) => a.node - b.node);
  return out;
})()`;

/** The set of node indices currently visible on the page. */
const VISIBLE_SET = `(() => {
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const out = [];
  document.querySelectorAll('[data-a11yfx-hfnode]').forEach((el) => {
    if (isVisible(el)) out.push(parseInt(el.getAttribute('data-a11yfx-hfnode'), 10));
  });
  return out;
})()`;

/** Viewport-relative centre of the node with the given index, or null. */
function centerOfScript(node: number): string {
  return `(() => {
    const el = document.querySelector('[data-a11yfx-hfnode="${node}"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`;
}

/** Centre of the union bounding box of the given revealed node indices, or null. */
function regionCenterScript(nodes: number[]): string {
  return `(() => {
    const want = new Set(${JSON.stringify(nodes)});
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, hit = false;
    document.querySelectorAll('[data-a11yfx-hfnode]').forEach((el) => {
      const n = parseInt(el.getAttribute('data-a11yfx-hfnode'), 10);
      if (!want.has(n)) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      hit = true;
      x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top);
      x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
    });
    return hit ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : null;
  })()`;
}

/** Focus the node with the given index (keyboard-equivalent reveal). */
function focusNodeScript(node: number): string {
  return `(() => {
    const el = document.querySelector('[data-a11yfx-hfnode="${node}"]');
    if (el && typeof el.focus === 'function') { el.focus(); return true; }
    return false;
  })()`;
}

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** Move the pointer to a neutral corner and blur, dismissing any open content. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resetState(page: any): Promise<void> {
  try {
    await page.mouse.move(0, 0);
    await page.evaluate(`document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
    await sleep(SETTLE_MS);
  } catch {
    // best-effort reset
  }
}

/** `a` ⊆ `b` — every revealed node index still present in the visible set. */
function allVisible(revealed: number[], visible: number[]): boolean {
  const set = new Set(visible);
  return revealed.every(n => set.has(n));
}

/** None of the revealed node indices present in the visible set. */
function noneVisible(revealed: number[], visible: number[]): boolean {
  const set = new Set(visible);
  return revealed.every(n => !set.has(n));
}

/**
 * Drive the app and observe up to `maxRoutes` pages, returning one observation
 * per page. Deterministic (sorted routes).
 */
export async function runHoverFocusSensor(
  opts: RunHoverFocusSensorOptions,
): Promise<HoverFocusObservation[]> {
  const cfg = { ...DEFAULTS, ...opts };
  const routes = [...opts.routes].sort((a, b) => a.path.localeCompare(b.path));
  const observations: HoverFocusObservation[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const browser: any = await launchBrowser();
  try {
    const page = await browser.newPage();
    for (const route of routes) {
      if (observations.length >= cfg.maxRoutes) break;
      const url = new URL(route.path, opts.baseUrl).href;
      try {
        const facts = await observePage(page, url, route.path, cfg.maxTriggersPerPage);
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

/** Observe one page's hover/focus pass and build its facts. */
async function observePage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  url: string,
  routePath: string,
  maxTriggers: number,
): Promise<HoverFocusFacts> {
  await page.goto(url, { waitUntil: 'networkidle0' });
  const candidates: Array<{ node: number; sig: string; focusable: boolean }> =
    await page.evaluate(TAG_SCRIPT);
  const probeCount = Math.min(candidates.length, maxTriggers);

  const targets: RawHoverTarget[] = [];
  let anyProbed = false;

  for (let i = 0; i < probeCount; i++) {
    const cand = candidates[i];
    await resetState(page);
    try {
      const probed = await probeCandidate(page, cand);
      anyProbed = true;
      if (probed) targets.push(probed);
    } catch {
      // This candidate failed to probe: skip it, never a fabricated verdict.
    }
  }

  await resetState(page);
  return buildHoverFocusFacts({
    routePath,
    candidatesFound: candidates.length,
    anyProbed,
    targets,
  });
}

/**
 * Probe one candidate: reveal via hover (then focus as fallback) and measure the
 * three properties. Returns null when the candidate revealed nothing.
 */
async function probeCandidate(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  cand: { node: number; sig: string; focusable: boolean },
): Promise<RawHoverTarget | null> {
  // Try pointer hover first.
  const hover = await revealAndMeasure(page, cand.node, 'hover');
  if (hover.revealed) return { sig: cand.sig, via: 'hover', revealed: true, ...hover.props };

  // Fall back to keyboard focus for focusable triggers.
  if (cand.focusable) {
    await resetState(page);
    const focus = await revealAndMeasure(page, cand.node, 'focus');
    if (focus.revealed) return { sig: cand.sig, via: 'focus', revealed: true, ...focus.props };
  }
  return null;
}

/**
 * Reveal a candidate's content via `via`, then measure dismissable / hoverable /
 * persistent against the newly-visible nodes.
 */
async function revealAndMeasure(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  node: number,
  via: 'hover' | 'focus',
): Promise<{ revealed: boolean; props: { dismissable: boolean; hoverable: boolean; persistent: boolean } }> {
  const noProps = { dismissable: false, hoverable: false, persistent: false };
  const baseline: number[] = await page.evaluate(VISIBLE_SET);

  // Reveal.
  if (via === 'hover') {
    const center: { x: number; y: number } | null = await page.evaluate(centerOfScript(node));
    if (!center) return { revealed: false, props: noProps };
    await page.mouse.move(center.x, center.y);
  } else {
    const ok: boolean = await page.evaluate(focusNodeScript(node));
    if (!ok) return { revealed: false, props: noProps };
  }
  await sleep(SETTLE_MS);

  const after: number[] = await page.evaluate(VISIBLE_SET);
  const base = new Set(baseline);
  const revealed = after.filter(n => !base.has(n));
  if (revealed.length === 0) return { revealed: false, props: noProps };

  // PERSISTENT — hold hover/focus and wait; revealed content must survive.
  await sleep(PERSIST_MS);
  const afterWait: number[] = await page.evaluate(VISIBLE_SET);
  const persistent = allVisible(revealed, afterWait);

  // HOVERABLE — move the pointer onto the revealed content; it must stay visible.
  let hoverable = false;
  const region: { x: number; y: number } | null = await page.evaluate(regionCenterScript(revealed));
  if (region) {
    await page.mouse.move(region.x, region.y);
    await sleep(SETTLE_MS);
    const afterHover: number[] = await page.evaluate(VISIBLE_SET);
    hoverable = allVisible(revealed, afterHover);
  }

  // DISMISSABLE — press Escape (pointer/focus unmoved from content); it must close.
  await page.keyboard.press('Escape');
  await sleep(SETTLE_MS);
  const afterEsc: number[] = await page.evaluate(VISIBLE_SET);
  const dismissable = noneVisible(revealed, afterEsc);

  return { revealed: true, props: { dismissable, hoverable, persistent } };
}
