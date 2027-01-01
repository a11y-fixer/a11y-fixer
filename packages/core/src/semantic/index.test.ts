import { describe, it, expect } from 'vitest';
import {
  semanticVeto,
  semanticValue,
  semanticCriterionOf,
  SEMANTIC_TOOLS,
  altTextVeto,
  linkNameVeto,
  linkPurposeLinkOnlyVeto,
  sensoryCharacteristicsVeto,
  descriptiveTextVeto,
  imageTextVeto,
  errorSuggestionVeto,
  ALT_TEXT_CRITERION,
  LINK_PURPOSE_CRITERION,
  LINK_PURPOSE_LINK_ONLY_CRITERION,
  SENSORY_CHARACTERISTICS_CRITERION,
  DESCRIPTIVE_TEXT_CRITERION,
  IMAGES_OF_TEXT_CRITERION,
  ERROR_SUGGESTION_CRITERION,
  type AltTextProposal,
  type LinkNameProposal,
  type LinkOnlyProposal,
  type SensoryInstructionProposal,
  type DescriptiveTextProposal,
  type ImageTextProposal,
  type ErrorSuggestionProposal,
} from './index.js';

const alt: AltTextProposal = {
  criterion: ALT_TEXT_CRITERION,
  path: 'a.tsx',
  locator: 'line:1',
  altText: 'A woman riding a red bicycle downhill',
  confidence: 0.9,
  rationale: 'r',
  context: '<section>cycling gear</section>',
  filename: 'hero.jpg',
};

// A legacy alt-text proposal that predates the `criterion` field.
const legacyAlt = { ...alt, criterion: undefined } as AltTextProposal;

const link: LinkNameProposal = {
  criterion: LINK_PURPOSE_CRITERION,
  path: 'b.tsx',
  locator: 'line:2',
  linkText: 'Read our 2024 accessibility report',
  confidence: 0.9,
  rationale: 'r',
  context: '<a>read more</a>',
  href: '/report',
};

const linkOnly: LinkOnlyProposal = {
  criterion: LINK_PURPOSE_LINK_ONLY_CRITERION,
  path: 'b9.tsx',
  locator: 'line:9',
  linkText: 'Download the 2024 annual report (PDF)',
  confidence: 0.9,
  rationale: 'r',
  context: '', // empty context is NOT a veto for 2.4.9 — judged on the text alone
  href: '/files/annual.pdf',
};

const sensory: SensoryInstructionProposal = {
  criterion: SENSORY_CHARACTERISTICS_CRITERION,
  path: 'c.tsx',
  locator: 'line:3',
  instructionText: 'Press the Submit button to continue',
  original: 'Press the button on the right',
  confidence: 0.9,
  rationale: 'r',
  context: '<p>Press the button on the right</p>',
};

const descriptive: DescriptiveTextProposal = {
  criterion: DESCRIPTIVE_TEXT_CRITERION,
  path: 'd.tsx',
  locator: 'line:4',
  descriptiveText: 'Pricing plans',
  original: 'Section',
  confidence: 0.9,
  rationale: 'r',
  context: '<section>…pricing tiers…</section>',
};

const imageText: ImageTextProposal = {
  criterion: IMAGES_OF_TEXT_CRITERION,
  path: 'e.tsx',
  locator: 'line:5',
  isTextImage: true,
  text: 'Summer Sale — 50% Off',
  confidence: 0.9,
  rationale: 'r',
  context: 'Image element: <img src="summer-banner.png">',
  filename: 'summer-banner.png',
};

const errorSuggestion: ErrorSuggestionProposal = {
  criterion: ERROR_SUGGESTION_CRITERION,
  path: 'f.tsx',
  locator: 'line:6',
  suggestionText: 'Enter an email like name@example.com',
  original: 'Invalid',
  confidence: 0.9,
  rationale: 'r',
  context: '<input type="email" /><span role="alert">Invalid</span>',
};

describe('semantic dispatch table', () => {
  it('SEMANTIC_TOOLS covers the seven governed criteria', () => {
    expect(SEMANTIC_TOOLS.map(t => t.criterion).sort()).toEqual([
      '1.1.1', '1.3.3', '1.4.5', '2.4.4', '2.4.6', '2.4.9', '3.3.3',
    ]);
  });

  it('semanticCriterionOf reads the field, defaulting legacy alt-text to 1.1.1', () => {
    expect(semanticCriterionOf(alt)).toBe('1.1.1');
    expect(semanticCriterionOf(link)).toBe('2.4.4');
    expect(semanticCriterionOf(linkOnly)).toBe('2.4.9');
    expect(semanticCriterionOf(sensory)).toBe('1.3.3');
    expect(semanticCriterionOf(descriptive)).toBe('2.4.6');
    expect(semanticCriterionOf(imageText)).toBe('1.4.5');
    expect(semanticCriterionOf(errorSuggestion)).toBe('3.3.3');
    expect(semanticCriterionOf(legacyAlt)).toBe('1.1.1');
  });

  it('semanticValue returns the criterion-specific proposed value', () => {
    expect(semanticValue(alt)).toBe(alt.altText);
    expect(semanticValue(link)).toBe(link.linkText);
    expect(semanticValue(linkOnly)).toBe(linkOnly.linkText);
    expect(semanticValue(sensory)).toBe(sensory.instructionText);
    expect(semanticValue(descriptive)).toBe(descriptive.descriptiveText);
    expect(semanticValue(imageText)).toBe(imageText.text);
    expect(semanticValue(errorSuggestion)).toBe(errorSuggestion.suggestionText);
    expect(semanticValue(legacyAlt)).toBe(legacyAlt.altText);
  });

  it('semanticVeto matches the criterion-specific veto exactly (dispatch parity)', () => {
    expect(semanticVeto(alt)).toEqual(
      altTextVeto({ altText: alt.altText, context: alt.context, filename: alt.filename }),
    );
    expect(semanticVeto(link)).toEqual(
      linkNameVeto({ linkText: link.linkText, context: link.context, href: link.href }),
    );
    expect(semanticVeto(linkOnly)).toEqual(
      linkPurposeLinkOnlyVeto({ linkText: linkOnly.linkText, context: linkOnly.context, href: linkOnly.href }),
    );
    expect(semanticVeto(sensory)).toEqual(
      sensoryCharacteristicsVeto({ instructionText: sensory.instructionText, context: sensory.context }),
    );
    expect(semanticVeto(descriptive)).toEqual(
      descriptiveTextVeto({ descriptiveText: descriptive.descriptiveText, context: descriptive.context }),
    );
    expect(semanticVeto(imageText)).toEqual(
      imageTextVeto({ isTextImage: imageText.isTextImage, text: imageText.text, context: imageText.context }),
    );
    expect(semanticVeto(errorSuggestion)).toEqual(
      errorSuggestionVeto({ suggestionText: errorSuggestion.suggestionText, context: errorSuggestion.context }),
    );
    // Legacy alt-text (no criterion) routes to the alt-text veto, not a mis-dispatch.
    expect(semanticVeto(legacyAlt)).toEqual(
      altTextVeto({ altText: legacyAlt.altText, context: legacyAlt.context, filename: legacyAlt.filename }),
    );
  });

  it('propagates a real veto reason through the dispatcher', () => {
    // href-only: link text that only echoes the href slug.
    const slugEcho: LinkNameProposal = { ...link, linkText: 'report', href: '/report' };
    expect(semanticVeto(slugEcho)).toEqual({ vetoed: true, reason: 'href-only' });
    // empty-context vetoes regardless of criterion.
    expect(semanticVeto({ ...alt, context: '  ' })).toEqual({ vetoed: true, reason: 'empty-context' });
  });
});
