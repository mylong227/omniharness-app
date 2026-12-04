export interface CollaborationTaskDraft {
  id: string;
  repositoryId: string;
  title: string;
  prompt: string;
  acceptance: string;
  contract: string;
  budget: string;
  dependencies: { taskId: string; kind: 'commit' | 'contract' | 'order' }[];
}
