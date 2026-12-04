export interface CollaborationCharge {
  id: string;
  orderId: string;
  actorId: string;
  model: string;
  accountIds: string[];
  phase: string;
  reservedMicros: number;
  actualMicros?: number;
  status: 'reserved' | 'unknown' | 'settled' | 'released';
  price: { input: number; output: number; version: number };
  createdAt: string;
  receipt?: string;
}
