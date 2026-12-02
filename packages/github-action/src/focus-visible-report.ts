// The focus-visible (WCAG 2.4.7) sensor contract for `check_run.output.text`, and
// the poster that publishes it. Like the 4.1.3 sensor, the driver ships FACTS
// ONLY — raw per-page focus observations and NO signed verdict. The conclusion it
// sets is a LOCAL, non-authoritative judgement (the same pure `judgeFocusVisible`
// the backend re-runs), so a page with an invisible focus indicator reds the PR
// the moment it ships, while the signed ledger claim is minted server-side.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/focus-visible-derive.ts`.
import { judgeFocusVisible, type FocusVisibleObservation } from '@a11y-fixer/core';
import type { OctokitLike } from './report.js';

/** The focus-visible contract schema; must match `FOCUS_VISIBLE_REPORT_SCHEMA` in the app. */
export const FOCUS_VISIBLE_REPORT_SCHEMA = 'a11y-fixer.focus-visible/1';

/** The Check Run name the sensor posts; must match the app's handler. */
export const FOCUS_VISIBLE_CHECK_RUN_NAME = 'a11y-fixer-focus-visible';

/** The browser engine the sensor drives. Provenance for the `runtime` claims. */
export const FOCUS_VISIBLE_ENGINE = 'puppeteer';
/** KEEP IN SYNC with the `puppeteer-core` dependency version that actually runs. */
export const FOCUS_VISIBLE_ENGINE_VERSION = '25.18.1';

/** The criterion this sensor observes. */
export const FOCUS_VISIBLE_CRITERION = '2.4.7';

export interface FocusVisibleReport {
  schema: typeof FOCUS_VISIBLE_REPORT_SCHEMA;
  sha: string;
  prNumber: number | null;
  engine: string;
  engineVersion: string;
  pages: Array<{ routeName: string; criterion: string; facts: FocusVisibleObservation['facts'] }>;
}

/** Build the facts-only focus-visible envelope from observed pages. */
export function buildFocusVisibleReport(
  observations: FocusVisibleObservation[],
  meta: { sha: string; prNumber: number | null },
): FocusVisibleReport {
  return {
    schema: FOCUS_VISIBLE_REPORT_SCHEMA,
    sha: meta.sha,
    prNumber: meta.prNumber,
    engine: FOCUS_VISIBLE_ENGINE,
    engineVersion: FOCUS_VISIBLE_ENGINE_VERSION,
    pages: observations.map(o => ({
      routeName: o.routeName,
      criterion: FOCUS_VISIBLE_CRITERION,
      facts: o.facts,
    })),
  };
}

/**
 * The LOCAL check conclusion, judged with the shared `judgeFocusVisible`:
 *  - `failure` if any observed page has an element with no visible focus indicator;
 *  - `success` if at least one page passed and none failed;
 *  - `neutral` when nothing was conclusively observed (all not-evaluated) — never
 *    red the build on an inconclusive run (A4).
 */
export function focusVisibleConclusion(
  observations: FocusVisibleObservation[],
): 'success' | 'failure' | 'neutral' {
  let anyPass = false;
  for (const o of observations) {
    const verdict = judgeFocusVisible(o.facts);
    if (verdict === 'fail') return 'failure';
    if (verdict === 'pass') anyPass = true;
  }
  return anyPass ? 'success' : 'neutral';
}

function summaryMarkdown(observations: FocusVisibleObservation[]): string {
  const rows = observations.map(o => {
    const v = judgeFocusVisible(o.facts);
    const icon = v === 'pass' ? '✅' : v === 'fail' ? '❌' : '➖';
    const missing = o.facts.targets.filter(t => !t.hasIndicator).length;
    const detail = v === 'fail' ? ` — ${missing} element(s) with no visible focus indicator` : '';
    return `- ${icon} \`${o.routeName}\` — ${v}${detail}`;
  });
  return [
    `**Focus-visible sensor (${FOCUS_VISIBLE_CRITERION})** — ${observations.length} page(s) observed.`,
    '',
    ...rows,
    '',
    '_Runtime results apply only to the pages observed, not the whole product._',
  ].join('\n');
}

/**
 * Post the focus-visible Check Run: a local conclusion for the fast CI signal,
 * plus the facts envelope in `output.text` for the backend to judge and sign.
 */
export async function postFocusVisibleCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  observations: FocusVisibleObservation[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  const conclusion = focusVisibleConclusion(observations);
  const report = buildFocusVisibleReport(observations, {
    sha: target.sha,
    prNumber: opts.prNumber ?? null,
  });
  const failed = observations.filter(o => judgeFocusVisible(o.facts) === 'fail').length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: FOCUS_VISIBLE_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion,
    output: {
      title:
        failed > 0
          ? `${failed} page(s) with an invisible focus indicator`
          : `${observations.length} page(s) checked`,
      summary: summaryMarkdown(observations),
      text: JSON.stringify(report),
    },
  });
}
