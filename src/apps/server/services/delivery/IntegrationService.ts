import { AppText } from '../../../i18n/AppText.ts';
import { DeliveryOrderState } from './DeliveryOrderState.ts';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { DeliveryOrder } from '../../../../types/delivery/DeliveryOrder.ts';
import { DeliveryRepository } from './DeliveryRepository.ts';
import { DeliveryGit } from './DeliveryGit.ts';
import { TaskWorkspaceManager } from './TaskWorkspaceManager.ts';
import { VerificationService } from './VerificationService.ts';
import { TaskReviewService } from './TaskReviewService.ts';
import type { DeliveryRuntimeFactory } from './DeliveryRuntimeFactory.ts';

/** Serializes candidate integration; acceptance always checks the actual source. */
export class IntegrationService {
  private readonly active = new Map<string, AbortController>();
  public constructor(
    private readonly repository: DeliveryRepository,
    private readonly git: DeliveryGit,
    private readonly workspaces: TaskWorkspaceManager,
    private readonly verification: VerificationService,
    private readonly review: TaskReviewService,
    private readonly factory: () => DeliveryRuntimeFactory,
    private readonly changed: (order: DeliveryOrder) => void,
  ) {}

  public isActive(id: string): boolean { return this.active.has(id); }
  public abortAll(): void { for (const controller of this.active.values()) controller.abort('shutdown'); }

  public async cancel(id: string): Promise<void> { this.active.get(id)?.abort('user'); while (this.active.has(id)) await delay(20); }
  public async close(): Promise<void> { this.abortAll(); while (this.active.size > 0) await delay(20); }

  public async integrate(id: string): Promise<DeliveryOrder> {
    if (this.isActive(id)) throw new Error(AppText.t('集成已在进行'));
    const factory = this.factory();
    const controller = new AbortController();
    this.active.set(id, controller);
    try {
      const order = this.repository.get(id);
      if (order.status === 'accepted' || order.status === 'archived' || order.tasks.some((task) => !['ready', 'integrated'].includes(task.status))) throw new Error(AppText.t('请先完成全部任务的验证与评审'));
      for (const task of order.tasks) {
        if (task.workspace !== undefined) await this.workspaces.validate(order, task.id, task.workspace, task.branch ?? '');
        const attempt = task.attempts.at(-1);
        if (task.workspace === undefined || attempt?.artifact === undefined || !DeliveryOrderState.inputsMatch(order, task) || await this.git.revision(task.workspace, controller.signal) !== attempt.revision) throw new Error(AppText.t('任务代码已变化：') + task.title);
      }
      const candidate = await this.workspaces.ensure(order, 'candidate', controller.signal);
      this.update(id, (record) => {
        record.status = 'running';
        record.candidate = { ...candidate, commit: '', evidence: [], findings: [] };
      });
      await this.git.serialized(async () => {
        const conflicts = await this.git.run(candidate.workspace, ['diff', '--name-only', '--diff-filter=U'], controller.signal);
        if (conflicts !== '') throw new Error(AppText.t('候选工作区仍有冲突，请解决并提交后重新集成：') + candidate.workspace);
        for (const task of order.tasks) {
          await this.git.run(candidate.workspace, ['-c', 'user.name=OmniHarness', '-c', 'user.email=omniharness@localhost', 'merge', '--no-edit', task.attempts.at(-1)!.artifact!], controller.signal);
        }
      });
      const attemptId = 'integration_' + randomUUID();
      const revision = await this.verification.run(candidate.workspace, order.checks, attemptId, join(this.repository.directory, 'tmp'), controller.signal,
        (evidence) => this.update(id, (record) => { record.candidate!.evidence.push(evidence); }));
      const reviewed = await this.review.review(candidate.workspace, order.base, order.acceptance, factory.model, controller.signal);
      this.update(id, (record) => { record.candidate!.findings = reviewed.findings; record.candidate!.reviewedRevision = reviewed.revision; });
      if (reviewed.findings.length > 0) throw new Error(AppText.t('集成评审发现问题：') + reviewed.findings.map((finding) => finding.path + ':' + finding.line + ' ' + finding.message).join('\n'));
      const commit = await this.git.seal(candidate.workspace, revision, 'delivery: integrate ' + order.title, candidate.branch, controller.signal);
      return this.update(id, (record) => {
        record.candidate!.commit = commit; record.candidate!.reviewedRevision = reviewed.revision;
        for (const task of record.tasks) task.status = 'integrated';
        record.status = 'awaiting_acceptance';
      });
    } catch (error) {
      this.update(id, (order) => { order.status = 'needs_attention'; order.error = error instanceof Error ? error.message : String(error); });
      throw error;
    } finally { this.active.delete(id); }
  }

  public async accept(id: string, expectedCommit: string): Promise<DeliveryOrder> {
    if (this.isActive(id)) throw new Error(AppText.t('集成正在进行'));
    const order = this.repository.get(id);
    const candidate = order.candidate;
    if (order.status === 'accepted' && order.acceptedCommit === expectedCommit) return order;
    if (order.status !== 'awaiting_acceptance' || candidate === undefined || candidate.commit !== expectedCommit) throw new Error(AppText.t('候选版本已变化，请刷新后验收'));
    const revision = await this.git.revision(candidate.workspace);
    if (await this.git.run(candidate.workspace, ['rev-parse', 'HEAD']) !== candidate.commit) throw new Error(AppText.t('候选提交已变化'));
    if (candidate.reviewedRevision !== revision || candidate.evidence.length !== order.checks.length || candidate.evidence.some((item) => item.status !== 'passed' || item.revision !== revision)) throw new Error(AppText.t('集成证据已过期'));
    return this.update(id, (record) => { record.status = 'accepted'; record.acceptedCommit = expectedCommit; });
  }

  public async finalizeReviewed(id: string): Promise<void> {
    const order = this.repository.get(id);
    const candidate = order.candidate;
    if (candidate === undefined || candidate.reviewedRevision === undefined || candidate.findings.some((finding) => finding.status === 'open')) return;
    const revision = await this.git.revision(candidate.workspace);
    if (candidate.reviewedRevision !== revision || candidate.evidence.length !== order.checks.length || candidate.evidence.some((item) => item.status !== 'passed' || item.revision !== revision)) throw new Error(AppText.t('候选验证已过期'));
    const commit = await this.git.seal(candidate.workspace, revision, 'delivery: reviewed ' + order.title, candidate.branch);
    this.update(id, (record) => { record.candidate!.commit = commit; for (const task of record.tasks) task.status = 'integrated'; record.status = 'awaiting_acceptance'; delete record.error; });
  }

  private update(id: string, change: (order: DeliveryOrder) => void): DeliveryOrder {
    const order = this.repository.change(id, change); this.changed(order); return order;
  }
}
