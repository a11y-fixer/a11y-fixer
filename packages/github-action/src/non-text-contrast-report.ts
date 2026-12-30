// The non-text-contrast (WCAG 1.4.11) sensor contract for `check_run.output.text`,
// and the poster that publishes it. Like the other sensors, the driver ships
// FACTS ONLY — raw per-page measured contrast observations and NO signed verdict.
// The conclusion it sets is a LOCAL, non-authoritative judgement (the same pure
// `judgeNonTextContrast` the backend re-runs), so a page with a sub-3:1 component
// reds the PR the moment it ships, while the signed ledger claim is minted
// server-side.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/non-text-contrast-derive.ts`.
import { judgeNonTextContrast, type NonTextContrastObservation } from '@a11y-fixer/core';
import type { OctokitLike } from './report.js';

/** The contract schema; must match `NON_TEXT_CONTRAST_REPORT_SCHEMA` in the app. */
export const NON_TEXT_CONTRAST_REPORT_SCHEMA = 'a11y-fixer.non-text-contrast/1';

/** The Check Run name the sensor posts; must match the app's handler. */
export const NON_TEXT_CONTRAST_CHECK_RUN_NAME = 'a11y-fixer-non-text-contrast';

/** The browser engine the sensor drives. Provenance for the `runtime` claims. */
export const NON_TEXT_CONTRAST_ENGINE = 'puppeteer';
/** KEEP IN SYNC with the `puppeteer-core` dependency version that actually runs. */
export const NON_TEXT_CONTRAST_ENGINE_VERSION = '25.18.1';

/** The criterion this sensor observes. */
export const NON_TEXT_CONTRAST_CRITERION = '1.4.11';

export interface NonTextContrastReport {
  schema: typeof NON_TEXT_CONTRAST_REPORT_SCHEMA;
  sha: string;
  prNumber: number | null;
  engine: string;
  engineVersion: string;
  pages: Array<{ routeName: string; criterion: string; facts: NonTextContrastObservation['facts'] }>;
}

/** Build the facts-only non-text-contrast envelope from observed pages. */
export function buildNonTextContrastReport(
  observations: NonTextContrastObservation[],
  meta: { sha: string; prNumber: number | null },
): NonTextContrastReport {
  return {
    schema: NON_TEXT_CONTRAST_REPORT_SCHEMA,
    sha: meta.sha,
    prNumber: meta.prNumber,
    engine: NON_TEXT_CONTRAST_ENGINE,
    engineVersion: NON_TEXT_CONTRAST_ENGINE_VERSION,
    pages: observations.map(o => ({
      routeName: o.routeName,
      criterion: NON_TEXT_CONTRAST_CRITERION,
      facts: o.facts,
    })),
  };
}

/**
 * The LOCAL check conclusion, judged with the shared `judgeNonTextContrast`:
 *  - `failure` if any observed page has a measured element below 3:1;
 *  - `success` if at least one page passed and none failed;
 *  - `neutral` when nothing was conclusively observed (all not-evaluated) — never
 *    red the build on an inconclusive run (A4).
 */
export function nonTextContrastConclusion(
  observations: NonTextContrastObservation[],
): 'success' | 'failure' | 'neutral' {
  let anyPass = false;
  for (const o of observations) {
    const verdict = judgeNonTextContrast(o.facts);
    if (verdict === 'fail') return 'failure';
    if (verdict === 'pass') anyPass = true;
  }
  return anyPass ? 'success' : 'neutral';
}

function summaryMarkdown(observations: NonTextContrastObservation[]): string {
  const rows = observations.map(o => {
    const v = judgeNonTextContrast(o.facts);
    const icon = v === 'pass' ? '✅' : v === 'fail' ? '❌' : '➖';
    const below = o.facts.targets.filter(t => !t.meets).length;
    const detail = v === 'fail' ? ` — ${below} element(s) below the 3:1 threshold` : '';
    return `- ${icon} \`${o.routeName}\` — ${v}${detail}`;
  });
  return [
    `**Non-text contrast sensor (${NON_TEXT_CONTRAST_CRITERION})** — ${observations.length} page(s) observed.`,
    '',
    ...rows,
    '',
    '_Runtime results apply only to the elements observed, not the whole product; graphical objects cannot be exhaustively enumerated._',
  ].join('\n');
}

/**
 * Post the non-text-contrast Check Run: a local conclusion for the fast CI
 * signal, plus the facts envelope in `output.text` for the backend to judge and
 * sign.
 */
export async function postNonTextContrastCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  observations: NonTextContrastObservation[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  const conclusion = nonTextContrastConclusion(observations);
  const report = buildNonTextContrastReport(observations, {
    sha: target.sha,
    prNumber: opts.prNumber ?? null,
  });
  const failed = observations.filter(o => judgeNonTextContrast(o.facts) === 'fail').length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: NON_TEXT_CONTRAST_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion,
    output: {
      title:
        failed > 0
          ? `${failed} page(s) with a sub-3:1 non-text element`
          : `${observations.length} page(s) checked`,
      summary: summaryMarkdown(observations),
      text: JSON.stringify(report),
    },
  });
}
