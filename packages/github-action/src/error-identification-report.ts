// The error-identification (WCAG 3.3.1) sensor contract for `check_run.output.text`,
// and the poster that publishes it. Like the other sensors, the driver ships
// FACTS ONLY — raw per-form error observations and NO signed verdict. The
// conclusion it sets is a LOCAL, non-authoritative judgement (the same pure
// `judgeErrorIdentification` the backend re-runs), so a form that detects an error
// without identifying it in text reds the PR the moment it ships, while the signed
// ledger claim is minted server-side.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/error-identification-derive.ts`.
import { judgeErrorIdentification, type ErrorIdentificationObservation } from '@a11y-fixer/core';
import type { OctokitLike } from './report.js';

/** The contract schema; must match `ERROR_IDENTIFICATION_REPORT_SCHEMA` in the app. */
export const ERROR_IDENTIFICATION_REPORT_SCHEMA = 'a11y-fixer.error-identification/1';

/** The Check Run name the sensor posts; must match the app's handler. */
export const ERROR_IDENTIFICATION_CHECK_RUN_NAME = 'a11y-fixer-error-identification';

/** The browser engine the sensor drives. Provenance for the `runtime` claims. */
export const ERROR_IDENTIFICATION_ENGINE = 'puppeteer';
/** KEEP IN SYNC with the `puppeteer-core` dependency version that actually runs. */
export const ERROR_IDENTIFICATION_ENGINE_VERSION = '25.18.1';

/** The criterion this sensor observes. */
export const ERROR_IDENTIFICATION_CRITERION = '3.3.1';

export interface ErrorIdentificationReport {
  schema: typeof ERROR_IDENTIFICATION_REPORT_SCHEMA;
  sha: string;
  prNumber: number | null;
  engine: string;
  engineVersion: string;
  pages: Array<{ routeName: string; criterion: string; facts: ErrorIdentificationObservation['facts'] }>;
}

/** Build the facts-only error-identification envelope from observed pages. */
export function buildErrorIdentificationReport(
  observations: ErrorIdentificationObservation[],
  meta: { sha: string; prNumber: number | null },
): ErrorIdentificationReport {
  return {
    schema: ERROR_IDENTIFICATION_REPORT_SCHEMA,
    sha: meta.sha,
    prNumber: meta.prNumber,
    engine: ERROR_IDENTIFICATION_ENGINE,
    engineVersion: ERROR_IDENTIFICATION_ENGINE_VERSION,
    pages: observations.map(o => ({
      routeName: o.routeName,
      criterion: ERROR_IDENTIFICATION_CRITERION,
      facts: o.facts,
    })),
  };
}

/**
 * The LOCAL check conclusion, judged with the shared `judgeErrorIdentification`:
 *  - `failure` if any observed page has a form that detected an error without
 *    identifying it in text;
 *  - `success` if at least one page passed and none failed;
 *  - `neutral` when nothing was conclusively observed (all not-evaluated) — never
 *    red the build on an inconclusive run (A4).
 */
export function errorIdentificationConclusion(
  observations: ErrorIdentificationObservation[],
): 'success' | 'failure' | 'neutral' {
  let anyPass = false;
  for (const o of observations) {
    const verdict = judgeErrorIdentification(o.facts);
    if (verdict === 'fail') return 'failure';
    if (verdict === 'pass') anyPass = true;
  }
  return anyPass ? 'success' : 'neutral';
}

function summaryMarkdown(observations: ErrorIdentificationObservation[]): string {
  const rows = observations.map(o => {
    const v = judgeErrorIdentification(o.facts);
    const icon = v === 'pass' ? '✅' : v === 'fail' ? '❌' : '➖';
    const unidentified = o.facts.forms.filter(f => f.errorDetected && !f.identifiedInText).length;
    const detail =
      v === 'fail' ? ` — ${unidentified} form(s) flagged an error with no text identification` : '';
    return `- ${icon} \`${o.routeName}\` — ${v}${detail}`;
  });
  return [
    `**Error-identification sensor (${ERROR_IDENTIFICATION_CRITERION})** — ${observations.length} page(s) observed.`,
    '',
    ...rows,
    '',
    '_Runtime results apply only to the forms observed, not the whole product._',
  ].join('\n');
}

/**
 * Post the error-identification Check Run: a local conclusion for the fast CI
 * signal, plus the facts envelope in `output.text` for the backend to judge and
 * sign.
 */
export async function postErrorIdentificationCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  observations: ErrorIdentificationObservation[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  const conclusion = errorIdentificationConclusion(observations);
  const report = buildErrorIdentificationReport(observations, {
    sha: target.sha,
    prNumber: opts.prNumber ?? null,
  });
  const failed = observations.filter(
    o => judgeErrorIdentification(o.facts) === 'fail',
  ).length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: ERROR_IDENTIFICATION_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion,
    output: {
      title:
        failed > 0
          ? `${failed} page(s) with an unidentified form error`
          : `${observations.length} page(s) checked`,
      summary: summaryMarkdown(observations),
      text: JSON.stringify(report),
    },
  });
}
