export interface CollaborationMember {
  id: string;
  name: string;
  role: 'owner' | 'admin' | 'developer' | 'reviewer' | 'observer' | 'budget';
  repositoryIds: string[];
  active: boolean;
  tokenHash: string;
  expiresAt?: string;
}
