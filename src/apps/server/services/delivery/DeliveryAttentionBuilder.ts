import type { DeliveryOrder } from '../../../../types/delivery/DeliveryOrder.ts';
import type { DeliveryAttentionItem } from '../../../../types/delivery/DeliveryAttentionItem.ts';
import type { DeliverySessionBinding } from '../../../../types/delivery/DeliverySessionBinding.ts';

/** Derives project-wide attention and active-session ownership from durable state. */
export class DeliveryAttentionBuilder {
  private constructor() {}
  public static from(orders: readonly DeliveryOrder[]): { attention: DeliveryAttentionItem[]; sessionBindings: DeliverySessionBinding[] } {
    const attention: DeliveryAttentionItem[] = []; const sessionBindings: DeliverySessionBinding[] = [];
    for (const order of orders) {
      if (order.status === 'archived') continue;
      for (const task of order.tasks) {
        const attempt = task.attempts.at(-1);
        if (task.status === 'running' && attempt?.status === 'running') sessionBindings.push({ orderId: order.id, taskId: task.id, attemptId: attempt.id, sessionId: attempt.sessionId, title: order.title + ' / ' + task.title });
        const open = attempt?.findings.filter((finding) => finding.status === 'open') ?? [];
        if (open.length > 0) attention.push({ orderId: order.id, taskId: task.id, title: task.title, kind: 'review', message: open.map((finding) => finding.severity + ': ' + finding.message).join('\n') });
        else if (task.status === 'failed' || task.status === 'interrupted') attention.push({ orderId: order.id, taskId: task.id, title: task.title, kind: task.status === 'interrupted' ? 'interrupted' : 'failure', message: task.reason ?? attempt?.error ?? '' });
      }
      if (order.error !== undefined) attention.push({ orderId: order.id, title: order.title, kind: order.candidate?.findings.some((finding) => finding.status === 'open') ? 'review' : 'failure', message: order.error });
    }
    return { attention, sessionBindings };
  }
}
