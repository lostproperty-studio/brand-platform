// The release gate's vocabulary: stages and the feature registry. Safe to import in client components.
// Every new tab or tool is registered here and given a stage per project:
//   off     nobody sees it
//   studio  studio staff only, in the studio preview (never when viewing as the client)
//   beta    the client sees it too, marked Beta
//   live    everyone, unmarked
// New features start at 'studio', so code can be merged and deployed without changing what any client sees.
// Only a studio admin moves a feature on, per project, in Admin settings → Releases.

export const STAGES = ['off', 'studio', 'beta', 'live'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = { off: 'Off', studio: 'Studio only', beta: 'Client beta', live: 'Live' };

export type FeatureKey = 'director' | 'photographer' | 'plugins' | 'support' | 'facts' | 'textGroups' | 'frames' | 'grid12' | 'lpType';

export const FEATURES: Record<FeatureKey, { name: string; about: string; default: Stage }> = {
  director: { name: 'Director', about: 'Plan, shoot and generate short-form video from the brand’s creative direction.', default: 'studio' },
  photographer: { name: 'Photographer', about: 'Collections of on-brand images: add, find, generate, check against the art direction and edit with effects.', default: 'studio' },
  plugins: { name: 'Plug-ins', about: 'The brand panel inside Canva, Microsoft Office and Google Workspace, and syncing to the client’s own file storage.', default: 'studio' },
  support: { name: 'Working with Lost Property', about: 'Chat with the Lost Property team from the Ask bar (answered in the studio’s Slack), requests as tickets, and booking paid sessions.', default: 'studio' },
  textGroups: { name: 'Grouped texts', about: 'Texts in a guideline section grouped in their own auto layout frame (⌘G in the guideline editor), with their own gap and alignment.', default: 'studio' },
  frames: { name: 'Frames and auto layout', about: 'Frames inside frames in guideline sections (⌘G, ⌥⌘G, ⇧A in the guideline editor), with Figma’s auto layout: freeform, vertical, horizontal or a grid.', default: 'studio' },
  grid12: { name: '12-column grid', about: 'Guideline sections on a 12-column grid with square rows, the margin and gutter set in Styles; layouts from the layout library place the content, then anything can be moved. Sections made before stay as they are.', default: 'studio' },
  lpType: { name: 'Platform typeface for text', about: 'The portal’s own typeface (KMR Waldenburg) for body text, captions, labels, buttons and the portal around the guidelines; the brand’s typefaces only for headlines and in live examples (type specimens, visuals).', default: 'studio' },
  facts: { name: 'Fact sheet', about: 'A fact sheet in the Writer: names, people, places, times and prices the client keeps up to date, used by the Writer as the truth.', default: 'studio' }
};

export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export const isFeature = (k: string): k is FeatureKey => k in FEATURES;
export const isStage = (s: string): s is Stage => (STAGES as readonly string[]).includes(s);

/** Whether someone sees a feature at this stage. `preview` = studio staff in the studio preview. */
export const canSee = (stage: Stage, preview: boolean) => stage === 'live' || stage === 'beta' || (stage === 'studio' && preview);

/** A small label for the nav and page: Labs for studio-only, Beta for client beta, nothing when live */
export const stageBadge = (stage: Stage) => (stage === 'studio' ? 'Labs' : stage === 'beta' ? 'Beta' : null);
