import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  detectSensoryInstruction,
  scanSensoryInstructions,
  SENSORY_INSTRUCTION_RULE,
} from './sensory-instructions.js';

describe('detectSensoryInstruction', () => {
  it('flags an instruction that points at a UI target by a sensory cue', () => {
    expect(detectSensoryInstruction('<p>Click the green button on the right to proceed.</p>'))
      .toMatch(/green button/);
    expect(detectSensoryInstruction('Select the round icon.')).toMatch(/round icon/);
  });

  it('does not flag when the target is also named', () => {
    expect(
      detectSensoryInstruction('<p>Click the green "Save" button on the right.</p>'),
    ).toBeNull();
    expect(
      detectSensoryInstruction('Click the red button labeled Delete.'),
    ).toBeNull();
  });

  it('does not flag without an instruction verb', () => {
    expect(detectSensoryInstruction('The green button is on the right.')).toBeNull();
  });

  it('does not flag without a sensory word adjacent to a UI noun', () => {
    expect(detectSensoryInstruction('Click the submit button to continue.')).toBeNull();
  });

  it('does not flag when the sensory word is far from the UI noun', () => {
    // "red" is 4+ tokens from "button", separated by non-connectors.
    expect(
      detectSensoryInstruction('Click the button after you read the red warning text.'),
    ).toBeNull();
  });

  it('returns null for empty/markup-only lines', () => {
    expect(detectSensoryInstruction('')).toBeNull();
    expect(detectSensoryInstruction('<div class="x">')).toBeNull();
  });
});

describe('scanSensoryInstructions', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'sensory-scan-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('emits a 1.3.3 violation with per-line nodes for flagged instructions', async () => {
    const file = path.join(dir, 'help.html');
    await writeFile(
      file,
      '<html><body>\n<p>To submit, click the green button on the right.</p>\n<p>All good here.</p>\n</body></html>',
    );
    const violations = await scanSensoryInstructions(dir);
    expect(violations).toHaveLength(1);
    expect(violations[0].id).toBe(SENSORY_INSTRUCTION_RULE);
    expect(violations[0].wcagId).toBe('1.3.3');
    expect(violations[0].nodes).toHaveLength(1);
    expect(violations[0].nodes[0].sourceFile).toBe(file);
    expect(violations[0].nodes[0].sourceLine).toBe(2);
  });

  it('scans Markdown as well as HTML', async () => {
    const file = path.join(dir, 'guide.md');
    await writeFile(file, 'Press the big blue button to start.');
    const violations = await scanSensoryInstructions(dir);
    expect(violations).toHaveLength(1);
    expect(violations[0].nodes[0].sourceLine).toBe(1);
  });

  it('returns [] for a clean tree', async () => {
    await mkdir(path.join(dir, 'sub'), { recursive: true });
    await writeFile(path.join(dir, 'sub', 'ok.html'), '<p>Click the Save button.</p>');
    expect(await scanSensoryInstructions(dir)).toEqual([]);
  });

  it('ignores non-text files', async () => {
    await writeFile(path.join(dir, 'app.tsx'), 'Click the green button on the right');
    expect(await scanSensoryInstructions(dir)).toEqual([]);
  });
});
