import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { A11yViolation } from '@a11y-fixer/core';
import {
  semanticVeto,
  gatedConfidence,
  SEMANTIC_QUEUE_THRESHOLD,
  type AltTextProposal,
} from '@a11y-fixer/core/semantic';
import type { ServerDeps } from '../deps.js';
import { scanFile, scanRepo } from '../scan.js';
import { formatProposals, type GatedProposal } from '../format.js';
import { textResult, errorResult } from './util.js';

const inputSchema = {
  file: z.string().optional().describe('A single file to propose alt text for.'),
  dir: z.string().optional().describe('A directory to propose alt text across.'),
};

/** Apply the deterministic veto floor to a raw (untrusted) model proposal. */
function gate(p: AltTextProposal): GatedProposal {
  const veto = semanticVeto(p);
  const confidence = gatedConfidence(p.confidence, veto);
  return {
    path: p.path,
    locator: p.locator,
    altText: p.altText,
    confidence,
    rationale: p.rationale,
    vetoed: veto.vetoed,
    vetoReason: veto.reason,
    wouldQueue: !veto.vetoed && confidence >= SEMANTIC_QUEUE_THRESHOLD,
  };
}

export function registerProposeAltText(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    'propose_alt_text',
    {
      title: 'Propose alt text for missing-alt images (suggestion only)',
      description:
        'For each missing-alt (WCAG 1.1.1) image with a known source location, propose alt text via the configured AI provider, then apply the deterministic veto floor. Returns PROPOSALS only — it never writes to disk, never signs, and never warrants. The backend re-gates and signs.',
      inputSchema,
    },
    async (args) => {
      if (!args.file && !args.dir) {
        return errorResult('Provide either `file` or `dir`.');
      }

      let violations: A11yViolation[];
      try {
        violations = args.file
          ? await scanFile(deps.scanSource, args.file)
          : await scanRepo(deps.scanSource, args.dir as string, 'jsx');
      } catch (err) {
        return errorResult(`Scan failed: ${err instanceof Error ? err.message : String(err)}`);
      }

      const proposer = await deps.loadProposer();
      if (!proposer.available) {
        // Honest: flag, never guess.
        return textResult(`No alt-text proposals: ${proposer.reason}`);
      }

      let raw: AltTextProposal[];
      try {
        raw = await proposer.generate(violations);
      } catch (err) {
        return errorResult(
          `Alt-text proposal generation failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      const gated = raw.map(gate);
      return textResult(
        formatProposals(gated, { provider: proposer.provider, model: proposer.model }),
      );
    },
  );
}
