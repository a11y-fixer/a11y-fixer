// The error-identification observer — drives a bounded invalid-submit probe in
// headless Chrome and records a raw 3.3.1 observation per form. Reuses the shared
// puppeteer loader (`launchBrowser`), so it adds NO new CI browser dependency. It
// observes; it never judges (error-identification-judge.ts does) and never signs
// (the backend does).
//
// This file is THIN browser glue (launch, goto, requestSubmit, read signals) and
// is excluded from coverage; the decision logic (what counts as a detected /
// identified error) lives in error-identification-observe-logic.ts and is
// unit-tested there.
//
// Safety: the probe leaves required fields EMPTY and calls `form.requestSubmit()`
// to provoke native + JS validation. It never fabricates input data. Each form is
// probed on a FRESH page load (isolation + determinism), and a form is marked
// ESCAPED — and dropped — if the submit navigates the page OR fires a mutating
// (non-GET) network request, so no real data is ever written.
import { launchBrowser } from '../detector/load-puppeteer.js';
import type { DiscoveredRoute } from './route-discovery.js';
import {
  buildErrorIdentificationFacts,
  type RawErrorForm,
} from './error-identification-observe-logic.js';
import type { ErrorIdentificationFacts } from './error-identification-facts.js';

/** One observed page: its route flow name and raw error-identification facts. */
export interface ErrorIdentificationObservation {
  routeName: string;
  facts: ErrorIdentificationFacts;
}

export interface RunErrorIdentificationSensorOptions {
  baseUrl: string;
  routes: DiscoveredRoute[];
  /** Cap on routes observed per run. */
  maxRoutes?: number;
  /** Cap on forms probed per page — bounds pages with many forms. */
  maxFormsPerPage?: number;
}

const DEFAULTS = { maxRoutes: 25, maxFormsPerPage: 5 };

/** Settle window (ms) for async (JS/framework) validation to update the DOM. */
const SETTLE_MS = 300;

/** Count the forms on the page (enumerated before any probe). */
const COUNT_FORMS = `(() => document.querySelectorAll('form').length)()`;

/**
 * Probe the `i`-th form: snapshot pre-existing error text, call requestSubmit,
 * then read the post-submit signals. Runs entirely in-page and returns the raw
 * booleans + field signatures (never the text itself). `escaped` is set by the
 * caller from navigation / network observation, not here.
 */
function probeFormScript(i: number): string {
  return `(() => {
  const sigOf = (el) => {
    const role = el.getAttribute('role') || '';
    const label = el.getAttribute('aria-label') || '';
    const name = el.getAttribute('name') || '';
    return el.tagName + '|' + role + '|' + label + '|' + name;
  };
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const text = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim();
  const isErrorSignal = (el) =>
    el.getAttribute('role') === 'alert' ||
    el.hasAttribute('aria-live') ||
    /(^|[\\s_-])(error|invalid)([\\s_-]|$)/i.test(el.className || '');

  const forms = document.querySelectorAll('form');
  const form = forms[${i}];
  if (!form) return null;

  // Pre-existing error-signal text inside the form (so static hints aren't
  // mistaken for a freshly-detected error).
  const preErrorText = new Set();
  form.querySelectorAll('*').forEach((el) => {
    if (isErrorSignal(el) && isVisible(el)) preErrorText.add(el.id + '::' + text(el));
  });

  try { if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.submit(); } catch (e) {}
  return { sig: sigOf(form), preErrorText: Array.from(preErrorText) };
})()`;
}

/** Read the post-submit signals for the `i`-th form, given its pre-error snapshot. */
function readFormScript(i: number, preErrorText: string[]): string {
  return `(() => {
  const pre = new Set(${JSON.stringify(preErrorText)});
  const text = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim();
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const sigOf = (el) => {
    const role = el.getAttribute('role') || '';
    const label = el.getAttribute('aria-label') || '';
    const name = el.getAttribute('name') || '';
    return el.tagName + '|' + role + '|' + label + '|' + name;
  };
  const isErrorSignal = (el) =>
    el.getAttribute('role') === 'alert' ||
    el.hasAttribute('aria-live') ||
    /(^|[\\s_-])(error|invalid)([\\s_-]|$)/i.test(el.className || '');
  const assocText = (field) => {
    const ids = ((field.getAttribute('aria-errormessage') || '') + ' ' + (field.getAttribute('aria-describedby') || '')).trim();
    if (!ids) return false;
    return ids.split(/\\s+/).some((id) => {
      const t = document.getElementById(id);
      return t && isVisible(t) && text(t).length > 0;
    });
  };

  const form = document.querySelectorAll('form')[${i}];
  if (!form) return { gone: true };

  const fields = Array.from(form.querySelectorAll('input, select, textarea'));
  const erroringFieldSigs = [];
  let nativeText = false;
  let ariaText = false;

  for (const f of fields) {
    const nativeInvalid = typeof f.checkValidity === 'function' && f.willValidate && !f.checkValidity();
    const ariaInvalid = f.getAttribute('aria-invalid') === 'true';
    if (nativeInvalid || ariaInvalid) {
      erroringFieldSigs.push(sigOf(f));
      if (nativeInvalid && (f.validationMessage || '').trim().length > 0) nativeText = true;
      if (ariaInvalid && assocText(f)) ariaText = true;
    }
  }

  // An error-signal element that appeared / gained text versus the pre-snapshot.
  let appearedAlertText = false;
  let appearedSignal = false;
  form.querySelectorAll('*').forEach((el) => {
    if (!isErrorSignal(el) || !isVisible(el)) return;
    const key = el.id + '::' + text(el);
    if (!pre.has(key)) {
      appearedSignal = true;
      if (text(el).length > 0) appearedAlertText = true;
    }
  });

  const errorDetected = erroringFieldSigs.length > 0 || appearedSignal;
  const identifiedInText = nativeText || ariaText || appearedAlertText;
  return { gone: false, errorDetected, identifiedInText, erroringFieldSigs };
})()`;
}

/**
 * Drive the app and observe up to `maxRoutes` pages, returning one observation per
 * page. Deterministic (sorted routes).
 */
export async function runErrorIdentificationSensor(
  opts: RunErrorIdentificationSensorOptions,
): Promise<ErrorIdentificationObservation[]> {
  const cfg = { ...DEFAULTS, ...opts };
  const routes = [...opts.routes].sort((a, b) => a.path.localeCompare(b.path));
  const observations: ErrorIdentificationObservation[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const browser: any = await launchBrowser();
  try {
    const page = await browser.newPage();
    for (const route of routes) {
      if (observations.length >= cfg.maxRoutes) break;
      const url = new URL(route.path, opts.baseUrl).href;
      try {
        const facts = await observePage(page, url, route.path, cfg.maxFormsPerPage);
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

/** Observe one page's error-identification pass and build its facts. */
async function observePage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  url: string,
  routePath: string,
  maxForms: number,
): Promise<ErrorIdentificationFacts> {
  await page.goto(url, { waitUntil: 'networkidle0' });
  const formsFound: number = await page.evaluate(COUNT_FORMS);
  const probeCount = Math.min(formsFound, maxForms);

  const forms: RawErrorForm[] = [];
  let anyProbed = false;

  for (let i = 0; i < probeCount; i++) {
    // Fresh load per form so one form's submit can't perturb another (isolation).
    await page.goto(url, { waitUntil: 'networkidle0' });

    // Watch for a mutating network request during the probe window.
    let mutatingRequest = false;
    const onRequest = (req: { method: () => string }) => {
      const m = (req.method() || 'GET').toUpperCase();
      if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') mutatingRequest = true;
    };
    page.on('request', onRequest);

    const urlBefore: string = page.url();
    let probe: { sig: string; preErrorText: string[] } | null = null;
    try {
      probe = await page.evaluate(probeFormScript(i));
    } catch {
      probe = null;
    }
    if (!probe) {
      page.off('request', onRequest);
      continue;
    }
    anyProbed = true;

    await new Promise(r => setTimeout(r, SETTLE_MS));
    const navigated = page.url() !== urlBefore;

    let read: {
      gone: boolean;
      errorDetected?: boolean;
      identifiedInText?: boolean;
      erroringFieldSigs?: string[];
    } = { gone: true };
    try {
      read = await page.evaluate(readFormScript(i, probe.preErrorText));
    } catch {
      read = { gone: true };
    }
    page.off('request', onRequest);

    const escaped = navigated || mutatingRequest || read.gone;
    forms.push({
      sig: probe.sig,
      escaped,
      errorDetected: read.errorDetected ?? false,
      identifiedInText: read.identifiedInText ?? false,
      erroringFieldSigs: read.erroringFieldSigs ?? [],
    });
  }

  return buildErrorIdentificationFacts({ routePath, formsFound, anyProbed, forms });
}
