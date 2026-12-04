import type { DeliveryOrder } from '../../../../../src/types/delivery/DeliveryOrder.ts';
import type { DeliverySnapshot } from '../../../../../src/types/delivery/DeliverySnapshot.ts';

export interface DeliveryCenterState {
  readonly snapshot: DeliverySnapshot | null;
  readonly order: DeliveryOrder | null;
  readonly loading: boolean;
  readonly operation: string | null;
  readonly error: string | null;
  readonly planDraft: string;
  readonly planDirty: boolean;
  readonly planBaseVersion: number;
  readonly goal: string;
  readonly commands: string;
  readonly acceptance: string;
  readonly concurrency: number;
  readonly dependencyPolicy: 'manual' | 'lockfile';
  readonly criteriaDraft: string;
  readonly inspection: { workspace: string; patch: string; revision: string } | null;
  readonly report: string | null;
}
