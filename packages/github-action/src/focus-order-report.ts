// The focus-order (WCAG 2.4.3) sensor contract for `check_run.output.text`, and
// the poster that publishes it. Like the 2.4.7 sensor, the driver ships FACTS
// ONLY — raw per-page tab-order observations (hashed identity + geometry) and NO
// signed verdict. The conclusion it sets is a LOCAL, non-authoritative judgement
// (the same pure `judgeFocusOrder` the backend re-runs), so a page whose tab
// order regresses the visual order reds the PR the moment it ships, while the
// signed ledger claim is minted server-side.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/focus-order-derive.ts`.
import { judgeFocusOrder, type FocusOrderObservation } from '@a11y-fixer/core';
import type { OctokitLike } from './report.js';

/** The focus-order contract schema; must match `FOCUS_ORDER_REPORT_SCHEMA` in the app. */
export const FOCUS_ORDER_REPORT_SCHEMA = 'a11y-fixer.focus-order/1';

/** The Check Run name the sensor posts; must match the app's handler. */
export const FOCUS_ORDER_CHECK_RUN_NAME = 'a11y-fixer-focus-order';

/** The browser engine the sensor drives. Provenance for the `runtime` claims. */
export const FOCUS_ORDER_ENGINE = 'puppeteer';
/** KEEP IN SYNC with the `puppeteer-core` dependency version that actually runs. */
export const FOCUS_ORDER_ENGINE_VERSION = '25.18.1';

/** The criterion this sensor observes. */
export const FOCUS_ORDER_CRITERION = '2.4.3';

export interface FocusOrderReport {
  schema: typeof FOCUS_ORDER_REPORT_SCHEMA;
  sha: string;
  prNumber: number | null;
  engine: string;
  engineVersion: string;
  pages: Array<{ routeName: string; criterion: string; facts: FocusOrderObservation['facts'] }>;
}

/** Build the facts-only focus-order envelope from observed pages. */
export function buildFocusOrderReport(
  observations: FocusOrderObservation[],
  meta: { sha: string; prNumber: number | null },
): FocusOrderReport {
  return {
    schema: FOCUS_ORDER_REPORT_SCHEMA,
    sha: meta.sha,
    prNumber: meta.prNumber,
    engine: FOCUS_ORDER_ENGINE,
    engineVersion: FOCUS_ORDER_ENGINE_VERSION,
    pages: observations.map(o => ({
      routeName: o.routeName,
      criterion: FOCUS_ORDER_CRITERION,
      facts: o.facts,
    })),
  };
}

/**
 * The LOCAL check conclusion, judged with the shared `judgeFocusOrder`:
 *  - `failure` if any observed page's tab order meaningfully regresses the visual order;
 *  - `success` if at least one page passed and none failed;
 *  - `neutral` when nothing was conclusively observed (all not-evaluated) — never
 *    red the build on an inconclusive run (A4).
 */
export function focusOrderConclusion(
  observations: FocusOrderObservation[],
): 'success' | 'failure' | 'neutral' {
  let anyPass = false;
  for (const o of observations) {
    const verdict = judgeFocusOrder(o.facts);
    if (verdict === 'fail') return 'failure';
    if (verdict === 'pass') anyPass = true;
  }
  return anyPass ? 'success' : 'neutral';
}

function summaryMarkdown(observations: FocusOrderObservation[]): string {
  const rows = observations.map(o => {
    const v = judgeFocusOrder(o.facts);
    const icon = v === 'pass' ? '✅' : v === 'fail' ? '❌' : '➖';
    const detail = v === 'fail' ? ' — tab order regresses the visual reading order' : '';
    return `- ${icon} \`${o.routeName}\` — ${v}${detail}`;
  });
  return [
    `**Focus-order sensor (${FOCUS_ORDER_CRITERION})** — ${observations.length} page(s) observed.`,
    '',
    ...rows,
    '',
    '_Runtime results apply only to the pages observed, not the whole product._',
  ].join('\n');
}

/**
 * Post the focus-order Check Run: a local conclusion for the fast CI signal, plus
 * the facts envelope in `output.text` for the backend to judge and sign.
 */
export async function postFocusOrderCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  observations: FocusOrderObservation[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  const conclusion = focusOrderConclusion(observations);
  const report = buildFocusOrderReport(observations, {
    sha: target.sha,
    prNumber: opts.prNumber ?? null,
  });
  const failed = observations.filter(o => judgeFocusOrder(o.facts) === 'fail').length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: FOCUS_ORDER_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion,
    output: {
      title:
        failed > 0
          ? `${failed} page(s) with a divergent focus order`
          : `${observations.length} page(s) checked`,
      summary: summaryMarkdown(observations),
      text: JSON.stringify(report),
    },
  });
}
