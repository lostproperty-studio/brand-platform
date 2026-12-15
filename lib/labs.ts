import type { Block } from '@/lib/figma/blocks';
import { withoutFrames } from '@/lib/frames';
import { canSee, type Stage } from '@/lib/featureStages';

export type Key = 'frames' | 'textGroups';
export type LabsStages = { frames: Stage; textGroups: Stage; client: string; admin: boolean };

/** Which Labs features a chapter's sections use that its client can't see yet. The portal shows those sections
 *  without them (flattened), so the editor would otherwise look different from what the client gets. */
export function unreleased(blocks: Block[], stages: Pick<LabsStages, Key>): Key[] {
  const live = blocks.filter((b) => !b.hidden);
  const out: Key[] = [];
  if (!canSee(stages.frames, false) && live.some((b) => withoutFrames(b) !== b)) out.push('frames');
  if (!canSee(stages.textGroups, false) && live.some((b) => (b.groups || []).some((g) => g.parts.length > 1))) out.push('textGroups');
  return out;
}
