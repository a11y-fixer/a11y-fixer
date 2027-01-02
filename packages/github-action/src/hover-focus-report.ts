// The hover/focus (WCAG 1.4.13) sensor contract for `check_run.output.text`, and
// the poster that publishes it. Like the other sensors, the driver ships FACTS
// ONLY — raw per-trigger hover/focus observations and NO signed verdict. The
// conclusion it sets is a LOCAL, non-authoritative judgement (the same pure
// `judgeHoverFocus` the backend re-runs), so a tooltip that isn't dismissable /
// hoverable / persistent reds the PR the moment it ships, while the signed ledger
// claim is minted server-side.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/hover-focus-derive.ts`.
import { judgeHoverFocus, type HoverFocusObservation } from '@a11y-fixer/core';
import type { OctokitLike } from './report.js';

/** The contract schema; must match `HOVER_FOCUS_REPORT_SCHEMA` in the app. */
export const HOVER_FOCUS_REPORT_SCHEMA = 'a11y-fixer.hover-focus/1';

/** The Check Run name the sensor posts; must match the app's handler. */
export const HOVER_FOCUS_CHECK_RUN_NAME = 'a11y-fixer-hover-focus';

/** The browser engine the sensor drives. Provenance for the `runtime` claims. */
export const HOVER_FOCUS_ENGINE = 'puppeteer';
/** KEEP IN SYNC with the `puppeteer-core` dependency version that actually runs. */
export const HOVER_FOCUS_ENGINE_VERSION = '25.18.1';

/** The criterion this sensor observes. */
export const HOVER_FOCUS_CRITERION = '1.4.13';

export interface HoverFocusReport {
  schema: typeof HOVER_FOCUS_REPORT_SCHEMA;
  sha: string;
  prNumber: number | null;
  engine: string;
  engineVersion: string;
  pages: Array<{ routeName: string; criterion: string; facts: HoverFocusObservation['facts'] }>;
}

/** Build the facts-only hover/focus envelope from observed pages. */
export function buildHoverFocusReport(
  observations: HoverFocusObservation[],
  meta: { sha: string; prNumber: number | null },
): HoverFocusReport {
  return {
    schema: HOVER_FOCUS_REPORT_SCHEMA,
    sha: meta.sha,
    prNumber: meta.prNumber,
    engine: HOVER_FOCUS_ENGINE,
    engineVersion: HOVER_FOCUS_ENGINE_VERSION,
    pages: observations.map(o => ({
      routeName: o.routeName,
      criterion: HOVER_FOCUS_CRITERION,
      facts: o.facts,
    })),
  };
}

/**
 * The LOCAL check conclusion, judged with the shared `judgeHoverFocus`:
 *  - `failure` if any observed page has a tooltip/popover that isn't dismissable,
 *    hoverable, and persistent;
 *  - `success` if at least one page passed and none failed;
 *  - `neutral` when nothing was conclusively observed (all not-evaluated) — never
 *    red the build on an inconclusive run (A4).
 */
export function hoverFocusConclusion(
  observations: HoverFocusObservation[],
): 'success' | 'failure' | 'neutral' {
  let anyPass = false;
  for (const o of observations) {
    const verdict = judgeHoverFocus(o.facts);
    if (verdict === 'fail') return 'failure';
    if (verdict === 'pass') anyPass = true;
  }
  return anyPass ? 'success' : 'neutral';
}

function summaryMarkdown(observations: HoverFocusObservation[]): string {
  const rows = observations.map(o => {
    const v = judgeHoverFocus(o.facts);
    const icon = v === 'pass' ? '✅' : v === 'fail' ? '❌' : '➖';
    const bad = o.facts.targets.filter(t => !(t.dismissable && t.hoverable && t.persistent)).length;
    const detail = v === 'fail' ? ` — ${bad} hover/focus target(s) not dismissable/hoverable/persistent` : '';
    return `- ${icon} \`${o.routeName}\` — ${v}${detail}`;
  });
  return [
    `**Hover/focus sensor (${HOVER_FOCUS_CRITERION})** — ${observations.length} page(s) observed.`,
    '',
    ...rows,
    '',
    '_Runtime results apply only to the triggers observed, not the whole product._',
  ].join('\n');
}

/**
 * Post the hover/focus Check Run: a local conclusion for the fast CI signal, plus
 * the facts envelope in `output.text` for the backend to judge and sign.
 */
export async function postHoverFocusCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  observations: HoverFocusObservation[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  const conclusion = hoverFocusConclusion(observations);
  const report = buildHoverFocusReport(observations, {
    sha: target.sha,
    prNumber: opts.prNumber ?? null,
  });
  const failed = observations.filter(o => judgeHoverFocus(o.facts) === 'fail').length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: HOVER_FOCUS_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion,
    output: {
      title:
        failed > 0
          ? `${failed} page(s) with non-conforming hover/focus content`
          : `${observations.length} page(s) checked`,
      summary: summaryMarkdown(observations),
      text: JSON.stringify(report),
    },
  });
}
