import type { ApprovalRequest, QuestionRequest } from '../../../types/models.ts';
import type { DeliverySessionBinding } from '../../../../../src/types/delivery/DeliverySessionBinding.ts';

export interface DeliveryPendingActions {
  approvals: ApprovalRequest[];
  questions: QuestionRequest[];
  bindings: readonly DeliverySessionBinding[];
}
