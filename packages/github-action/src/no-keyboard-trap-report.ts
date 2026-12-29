// The no-keyboard-trap (WCAG 2.1.2) sensor contract for `check_run.output.text`,
// and the poster that publishes it. Like the other sensors, the driver ships
// FACTS ONLY — raw per-page keyboard-trap observations and NO signed verdict. The
// conclusion it sets is a LOCAL, non-authoritative judgement (the same pure
// `judgeKeyboardTrap` the backend re-runs), so a page that traps keyboard focus
// reds the PR the moment it ships, while the signed ledger claim is minted
// server-side.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/no-keyboard-trap-derive.ts`.
import { judgeKeyboardTrap, type KeyboardTrapObservation } from '@a11y-fixer/core';
import type { OctokitLike } from './report.js';

/** The contract schema; must match `NO_KEYBOARD_TRAP_REPORT_SCHEMA` in the app. */
export const NO_KEYBOARD_TRAP_REPORT_SCHEMA = 'a11y-fixer.no-keyboard-trap/1';

/** The Check Run name the sensor posts; must match the app's handler. */
export const NO_KEYBOARD_TRAP_CHECK_RUN_NAME = 'a11y-fixer-no-keyboard-trap';

/** The browser engine the sensor drives. Provenance for the `runtime` claims. */
export const NO_KEYBOARD_TRAP_ENGINE = 'puppeteer';
/** KEEP IN SYNC with the `puppeteer-core` dependency version that actually runs. */
export const NO_KEYBOARD_TRAP_ENGINE_VERSION = '25.18.1';

/** The criterion this sensor observes. */
export const NO_KEYBOARD_TRAP_CRITERION = '2.1.2';

export interface NoKeyboardTrapReport {
  schema: typeof NO_KEYBOARD_TRAP_REPORT_SCHEMA;
  sha: string;
  prNumber: number | null;
  engine: string;
  engineVersion: string;
  pages: Array<{ routeName: string; criterion: string; facts: KeyboardTrapObservation['facts'] }>;
}

/** Build the facts-only no-keyboard-trap envelope from observed pages. */
export function buildNoKeyboardTrapReport(
  observations: KeyboardTrapObservation[],
  meta: { sha: string; prNumber: number | null },
): NoKeyboardTrapReport {
  return {
    schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA,
    sha: meta.sha,
    prNumber: meta.prNumber,
    engine: NO_KEYBOARD_TRAP_ENGINE,
    engineVersion: NO_KEYBOARD_TRAP_ENGINE_VERSION,
    pages: observations.map(o => ({
      routeName: o.routeName,
      criterion: NO_KEYBOARD_TRAP_CRITERION,
      facts: o.facts,
    })),
  };
}

/**
 * The LOCAL check conclusion, judged with the shared `judgeKeyboardTrap`:
 *  - `failure` if any observed page confines keyboard focus with no escape;
 *  - `success` if at least one page passed and none failed;
 *  - `neutral` when nothing was conclusively observed (all not-evaluated) — never
 *    red the build on an inconclusive run (A4).
 */
export function noKeyboardTrapConclusion(
  observations: KeyboardTrapObservation[],
): 'success' | 'failure' | 'neutral' {
  let anyPass = false;
  for (const o of observations) {
    const verdict = judgeKeyboardTrap(o.facts);
    if (verdict === 'fail') return 'failure';
    if (verdict === 'pass') anyPass = true;
  }
  return anyPass ? 'success' : 'neutral';
}

function summaryMarkdown(observations: KeyboardTrapObservation[]): string {
  const rows = observations.map(o => {
    const v = judgeKeyboardTrap(o.facts);
    const icon = v === 'pass' ? '✅' : v === 'fail' ? '❌' : '➖';
    const trapped = o.facts.confinement?.cycleSigHashes.length ?? 0;
    const detail =
      v === 'fail' ? ` — focus confined to ${trapped} element(s) with no keyboard escape` : '';
    return `- ${icon} \`${o.routeName}\` — ${v}${detail}`;
  });
  return [
    `**No-keyboard-trap sensor (${NO_KEYBOARD_TRAP_CRITERION})** — ${observations.length} page(s) observed.`,
    '',
    ...rows,
    '',
    '_Runtime results apply only to the pages observed, not the whole product._',
  ].join('\n');
}

/**
 * Post the no-keyboard-trap Check Run: a local conclusion for the fast CI signal,
 * plus the facts envelope in `output.text` for the backend to judge and sign.
 */
export async function postNoKeyboardTrapCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  observations: KeyboardTrapObservation[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  const conclusion = noKeyboardTrapConclusion(observations);
  const report = buildNoKeyboardTrapReport(observations, {
    sha: target.sha,
    prNumber: opts.prNumber ?? null,
  });
  const failed = observations.filter(o => judgeKeyboardTrap(o.facts) === 'fail').length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: NO_KEYBOARD_TRAP_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion,
    output: {
      title:
        failed > 0
          ? `${failed} page(s) with a keyboard trap`
          : `${observations.length} page(s) checked`,
      summary: summaryMarkdown(observations),
      text: JSON.stringify(report),
    },
  });
}
