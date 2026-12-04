import type { SessionEvent } from '../../../../host/kernel/contracts.ts';
import type { ModelPort } from '../../../../host/kernel/contracts.ts';
import type { AgentResult } from '../../../../host/kernel/core.ts';
import type { DeliveryExecutionEnvironment } from '../../../../types/delivery/DeliveryExecutionEnvironment.ts';

/** Frozen model/approval configuration; each execution creates its own runtime. */
export interface DeliveryRuntimeFactory {
  readonly model: ModelPort;
  events?(sessionId: string): Promise<readonly SessionEvent[]>;
  execute(workspace: string, sessionId: string, prompt: string, signal: AbortSignal, environment?: DeliveryExecutionEnvironment): Promise<AgentResult>;
}
