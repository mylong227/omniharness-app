import type { CollaborationSnapshot } from '../../../../../src/types/delivery/CollaborationSnapshot.ts';
import type { CollaborationTaskDraft } from './CollaborationTaskDraft.ts';

export interface CollaborationViewState {
  snapshot: CollaborationSnapshot | null;
  page: string;
  selectedId: string | null;
  busy: boolean;
  error: string | null;
  modal: string | null;
  draft: Record<string, string | boolean>;
  tasks: CollaborationTaskDraft[];
  result: unknown;
}
