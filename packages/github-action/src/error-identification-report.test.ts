import { describe, it, expect, vi } from 'vitest';
import type { ErrorIdentificationObservation } from '@a11y-fixer/core';
import {
  buildErrorIdentificationReport,
  errorIdentificationConclusion,
  postErrorIdentificationCheckRun,
  ERROR_IDENTIFICATION_REPORT_SCHEMA,
  ERROR_IDENTIFICATION_CHECK_RUN_NAME,
} from './error-identification-report.js';
import type { OctokitLike } from './report.js';

function obs(
  routeName: string,
  forms: Array<{ detected: boolean; identified: boolean }>,
  settled = true,
): ErrorIdentificationObservation {
  return {
    routeName,
    facts: {
      routeLabel: routeName,
      settled,
      forms: forms.map((f, i) => ({
        formSigHash: `h${i}`,
        errorDetected: f.detected,
        identifiedInText: f.identified,
        erroringFieldSigHashes: f.detected ? [`field${i}`] : [],
      })),
    },
  };
}

describe('errorIdentificationConclusion — local CI signal', () => {
  it('failure when any page has a detected-but-unidentified error', () => {
    expect(
      errorIdentificationConclusion([
        obs('/a', [{ detected: true, identified: true }]),
        obs('/b', [{ detected: true, identified: false }]),
      ]),
    ).toBe('failure');
  });
  it('success when every detecting form identified the error', () => {
    expect(
      errorIdentificationConclusion([obs('/a', [{ detected: true, identified: true }])]),
    ).toBe('success');
  });
  it('neutral when nothing conclusive', () => {
    expect(errorIdentificationConclusion([obs('/x', [], false)])).toBe('neutral');
    expect(errorIdentificationConclusion([obs('/clean', [])])).toBe('neutral');
    expect(errorIdentificationConclusion([])).toBe('neutral');
  });
});

describe('buildErrorIdentificationReport', () => {
  it('ships facts only under the versioned schema', () => {
    const report = buildErrorIdentificationReport([obs('/b', [{ detected: true, identified: true }])], {
      sha: 'deadbeef',
      prNumber: 7,
    });
    expect(report.schema).toBe(ERROR_IDENTIFICATION_REPORT_SCHEMA);
    expect(report.pages[0]).toMatchObject({ routeName: '/b', criterion: '3.3.1' });
    expect(report.pages[0]).not.toHaveProperty('state'); // no verdict travels; backend judges
  });
});

describe('postErrorIdentificationCheckRun', () => {
  it('posts the check with its own name, conclusion, and facts text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = { rest: { checks: { create, update: vi.fn() }, issues: {} } } as unknown as OctokitLike;
    await postErrorIdentificationCheckRun(
      octokit,
      { owner: 'o', repo: 'r', sha: 'sha1' },
      [obs('/b', [{ detected: true, identified: false }])],
      { prNumber: 7 },
    );
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(ERROR_IDENTIFICATION_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('failure');
    expect(JSON.parse(arg.output.text).schema).toBe(ERROR_IDENTIFICATION_REPORT_SCHEMA);
  });
});
