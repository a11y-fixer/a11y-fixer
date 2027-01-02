import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation, A11yNode } from '../../detector/index.js';

/**
 * Returns the media element tag (`<video>` or `<audio>`) in `node.html`,
 * falling back to `media` when the snippet is missing or unrecognizable.
 */
function mediaTag(node: A11yNode | undefined): string {
  const match = (node?.html ?? '').match(/^\s*<(video|audio)\b/i);
  return match ? `<${match[1].toLowerCase()}>` : 'media';
}

/**
 * Returns true when a `<video>` or `<audio>` HTML snippet contains a `<track>`
 * element supplying captions or subtitles (with a `src` attribute).
 * Bounded, attribute-order-independent scan (ReDoS-safe).
 */
export function hasCaptionsTrack(html: string): boolean {
  const tracks = html.match(/<track\b[^>]*>/gi);
  if (!tracks) return false;
  return tracks.some(
    (tag) =>
      /\s+kind\s*=\s*["']?(?:captions|subtitles)["']?(?=\s|>|\/|$)/i.test(tag) &&
      /\s+src\s*=\s*(?:"[^"]+"|'[^']+'|[^\s>"']+)/i.test(tag),
  );
}

/**
 * Handles axe `video-caption` (WCAG 1.2.2, Level A) — prerecorded `<video>` or
 * `<audio>` elements missing captions or transcripts.
 *
 * Always human-flagged, never auto-fixed: accurate captions and transcripts
 * cannot be fabricated without reviewing the actual media content, and shipping
 * invented text would create a misleading conformance claim. Follows the same
 * detect-and-flag pattern as `LandmarkUniqueFixer` and `RegionFixer`.
 */
export class VideoCaptionFixer implements Fixer {
  readonly wcagId = '1.2.2';
  readonly bucket = 'human-flagged' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'video-caption';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    const tag = mediaTag(node);
    const hasTrack = node?.html ? hasCaptionsTrack(node.html) : false;
    const guidance =
      tag === '<audio>'
        ? 'Provide an accurate text transcript alongside the audio element.'
        : 'Add a verified <track kind="captions" src="..." srclang="..." label="..."> element (or an equivalent transcript for audio-only media).';
    const status = hasTrack
      ? `${tag} includes a captions/subtitles track, but was flagged for verification.`
      : `${tag} is missing captions or a transcript.`;
    const note = `${status} ${guidance} Captions are never auto-generated.`;

    return {
      wcagId: this.wcagId,
      bucket: 'human-flagged',
      applied: false,
      description: note,
      before: node?.html ?? '',
      humanNote: note,
    };
  }
}
