export interface CollaborationAccount {
  id: string;
  scope: 'organization' | 'project' | 'order' | 'task';
  ownerId: string;
  period: string;
  limitMicros: number;
  spentMicros: number;
  reservedMicros: number;
}
