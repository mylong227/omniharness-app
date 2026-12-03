import type { DeliveryOrderSummary } from './DeliveryOrderSummary.ts';

export interface DeliverySnapshot {
  readonly repo: string;
  readonly sequence: number;
  readonly orders: readonly DeliveryOrderSummary[];
  readonly active: number;
}
