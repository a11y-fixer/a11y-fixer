import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { createServer } from './server.js';
import { CapturingServer } from './test-harness.js';
import { registerScanRepo } from './tools/scan-repo.js';
import { registerScanFile } from './tools/scan-file.js';
import { registerProposeAltText } from './tools/propose-alt-text.js';
import { registerCheckConformance } from './tools/check-conformance.js';
import { registerListApprovals } from './tools/list-approvals.js';
import type { ServerDeps } from './deps.js';
import type { BackendConfig } from './config.js';

function altViolation(file: string, line: number): A11yViolation {
  return {
    id: 'image-alt',
    wcagId: '1.1.1',
    impact: 'critical',
    description: 'Images must have alt text',
    helpUrl: 'https://example.com',
    nodes: [{ html: '<img src="a.png">', target: ['img'], failureSummary: 'no alt', sourceFile: file, sourceLine: line }],
  };
}

function makeDeps(overrides: Partial<ServerDeps> = {}): ServerDeps {
  return {
    scanSource: vi.fn(async () => []) as never,
    loadProposer: async () => ({ available: false, reason: 'no key' }),
    resolveBackend: () => null,
    resolveInstallationId: () => null,
    makeClient: () => {
      throw new Error('should not be called');
    },
    ...overrides,
  };
}

describe('createServer', () => {
  it('registers all five tools', () => {
    const cap = new CapturingServer();
    const deps = makeDeps();
    registerScanRepo(cap.asMcpServer(), deps);
    registerScanFile(cap.asMcpServer(), deps);
    registerProposeAltText(cap.asMcpServer(), deps);
    registerCheckConformance(cap.asMcpServer(), deps);
    registerListApprovals(cap.asMcpServer(), deps);
    expect([...cap.tools.keys()].sort()).toEqual([
      'check_conformance_status',
      'list_approval_queue',
      'propose_alt_text',
      'scan_file',
      'scan_repo',
    ]);
  });

  it('builds a real McpServer with defaults without throwing', () => {
    expect(() => createServer()).not.toThrow();
  });

  it('exposes no signing/approval/decide tool (the hard boundary)', () => {
    const cap = new CapturingServer();
    const deps = makeDeps();
    registerCheckConformance(cap.asMcpServer(), deps);
    registerListApprovals(cap.asMcpServer(), deps);
    registerProposeAltText(cap.asMcpServer(), deps);
    for (const name of cap.tools.keys()) {
      expect(name).not.toMatch(/sign|warrant|approve|decide|reject/);
    }
  });
});

describe('scan tools', () => {
  it('scan_repo rejects url mode without a url', async () => {
    const cap = new CapturingServer();
    registerScanRepo(cap.asMcpServer(), makeDeps());
    const res = await cap.call('scan_repo', { dir: '.', mode: 'url' });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/requires a `url`/);
  });

  it('scan_repo reports no violations cleanly', async () => {
    const cap = new CapturingServer();
    registerScanRepo(cap.asMcpServer(), makeDeps());
    const res = await cap.call('scan_repo', { dir: '.' });
    expect(res.isError).toBe(false);
    expect(res.text).toMatch(/No accessibility violations/);
  });

  it('scan_repo surfaces a puppeteer-missing hint for html mode', async () => {
    const err = Object.assign(new Error('Cannot find package puppeteer'), { code: 'ERR_MODULE_NOT_FOUND' });
    const deps = makeDeps({
      scanSource: vi.fn(async () => {
        throw err;
      }) as never,
    });
    const cap = new CapturingServer();
    registerScanRepo(cap.asMcpServer(), deps);
    const res = await cap.call('scan_repo', { dir: '.', mode: 'html' });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/requires puppeteer/);
  });

  it('scan_file filters to the target file', async () => {
    const deps = makeDeps({
      scanSource: vi.fn(async () => [altViolation(process.cwd() + '/src/Page.tsx', 4)]) as never,
    });
    const cap = new CapturingServer();
    registerScanFile(cap.asMcpServer(), deps);
    const res = await cap.call('scan_file', { file: 'src/Page.tsx' });
    expect(res.text).toMatch(/1\.1\.1/);
  });
});
