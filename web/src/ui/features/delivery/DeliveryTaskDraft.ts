import type { DeliveryTask } from '../../../../../src/types/delivery/DeliveryTask.ts';

export type DeliveryTaskDraft = Pick<DeliveryTask, 'id' | 'title' | 'prompt' | 'acceptance' | 'dependsOn' | 'checkNames' | 'outputs'>;
