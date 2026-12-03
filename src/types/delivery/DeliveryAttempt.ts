import type { DeliveryEvidence } from './DeliveryEvidence.ts';
import type { DeliveryFinding } from './DeliveryFinding.ts';

export interface DeliveryAttempt {
  readonly id: string;
  readonly sessionId: string;
  readonly startedAt: string;
  readonly model: string;
  readonly inputs: Record<string, string>;
  endedAt?: string;
  status: 'running' | 'ready' | 'failed' | 'canceled' | 'interrupted';
  phase: 'preparing' | 'implementing' | 'verifying' | 'reviewing' | 'finished';
  revision?: string;
  artifact?: string;
  summary?: string;
  error?: string;
  evidence: DeliveryEvidence[];
  findings: DeliveryFinding[];
  reviewRevision?: string;
}
