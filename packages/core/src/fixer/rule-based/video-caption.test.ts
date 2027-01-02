import { describe, it, expect } from 'vitest';
import { VideoCaptionFixer, hasCaptionsTrack } from './video-caption.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(html: string, id = 'video-caption'): A11yViolation {
  return {
    id,
    wcagId: '1.2.2',
    impact: 'critical',
    description: 'Ensures <video> elements have captions',
    helpUrl: '',
    nodes: [{ html, target: ['video'], failureSummary: '' }],
  };
}

describe('hasCaptionsTrack', () => {
  it('returns false for caption-less <video> and <audio> elements', () => {
    expect(hasCaptionsTrack('<video src="intro.mp4" controls></video>')).toBe(false);
    expect(hasCaptionsTrack('<audio src="pod.mp3" controls></audio>')).toBe(false);
  });

  it('returns false when <track> is not captions/subtitles or lacks src', () => {
    expect(hasCaptionsTrack('<video><track kind="chapters" src="ch.vtt"></video>')).toBe(false);
    expect(hasCaptionsTrack('<video><track kind="captions"></video>')).toBe(false);
    expect(
      hasCaptionsTrack('<video><track kind="chapters" data-kind="captions" src="ch.vtt"></video>'),
    ).toBe(false);
    expect(hasCaptionsTrack('<video><track kind="captions" data-src="en.vtt"></video>')).toBe(
      false,
    );
  });

  it('returns true when a captions or subtitles track with src is present', () => {
    expect(
      hasCaptionsTrack('<video><track kind="captions" src="en.vtt" srclang="en"></video>'),
    ).toBe(true);
    expect(
      hasCaptionsTrack('<video><track src="fr.vtt" kind="subtitles" label="Français"></video>'),
    ).toBe(true);
  });
});

describe('VideoCaptionFixer', () => {
  const fixer = new VideoCaptionFixer('/repo');

  it('canFix matches video-caption, not another rule id', () => {
    expect(fixer.canFix(violation('<video src="a.mp4"></video>'))).toBe(true);
    expect(fixer.canFix(violation('<video src="a.mp4"></video>', 'region'))).toBe(false);
  });

  it('always human-flags caption-less <video> without auto-fixing', async () => {
    const result = await fixer.fix(violation('<video src="demo.mp4" controls></video>'));
    expect(result.wcagId).toBe('1.2.2');
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.humanNote).toContain('<video>');
    expect(result.humanNote).toContain('<track kind="captions"');
    expect(result.humanNote).toContain('never auto-generated');
  });

  it('asks for a transcript when flagging caption-less <audio>', async () => {
    const result = await fixer.fix(violation('<audio src="talk.mp3" controls></audio>'));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.humanNote).toContain('<audio>');
    expect(result.humanNote).toContain('transcript');
  });

  it('notes verification when a track is already present in the snippet', async () => {
    const result = await fixer.fix(
      violation('<video><track kind="captions" src="en.vtt"></video>'),
    );
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.humanNote).toContain('verification');
  });

  it('degrades gracefully when there is no node html', async () => {
    const v = violation('');
    v.nodes = [];
    const result = await fixer.fix(v);
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.humanNote).toContain('media');
  });
});
