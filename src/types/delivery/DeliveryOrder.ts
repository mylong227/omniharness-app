import type { DeliveryCheck } from './DeliveryCheck.ts';
import type { DeliveryTask } from './DeliveryTask.ts';
import type { DeliveryEvidence } from './DeliveryEvidence.ts';

export interface DeliveryOrder {
  readonly id: string;
  readonly repo: string;
  readonly base: string;
  readonly createdAt: string;
  readonly requestId: string;
  title: string;
  goal: string;
  acceptance: string[];
  checks: DeliveryCheck[];
  concurrency: number;
  planVersion: number;
  version: number;
  updatedAt: string;
  status: 'draft' | 'running' | 'paused' | 'needs_attention' | 'awaiting_acceptance' | 'accepted' | 'archived';
  tasks: DeliveryTask[];
  plans: { version: number; tasks: DeliveryTask[] }[];
  error?: string;
  workflowRunId?: string;
  candidate?: { workspace: string; branch: string; commit: string; evidence: DeliveryEvidence[]; reviewedRevision?: string; findings: import('./DeliveryFinding.ts').DeliveryFinding[]; };
  acceptedCommit?: string;
}
