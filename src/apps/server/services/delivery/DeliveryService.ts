import { AppText } from '../../../i18n/AppText.ts';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { OmniHome } from '../../../../host/kernel/util.ts';
import type { SubagentPortsShape } from '../../../../host/kernel/contracts.ts';
import { DeliveryGit } from './DeliveryGit.ts';
import { DeliveryCapacity } from './DeliveryCapacity.ts';
import { DeliveryProject } from './DeliveryProject.ts';
import type { DeliveryRuntimeFactory } from './DeliveryRuntimeFactory.ts';

/** Application-wide admission and project registry; active projects stay bound. */
export class DeliveryService {
  private readonly projects = new Map<string, DeliveryProject>();
  private readonly pending = new Map<string, Promise<DeliveryProject>>();
  private readonly capacity = new DeliveryCapacity(3);
  private readonly validationCapacity = new DeliveryCapacity(1);
  private readonly git: DeliveryGit;
  private closed = false;
  public constructor(
    private readonly workspace: () => string,
    private readonly ports: () => SubagentPortsShape,
    private readonly factory: () => DeliveryRuntimeFactory,
    private readonly notify: (event: string, params: Record<string, unknown>) => void,
    private readonly directory = join(OmniHome.dir(), 'deliveries'),
  ) { this.git = new DeliveryGit(join(directory, 'indices')); }

  public async project(expectedRepo?: unknown): Promise<DeliveryProject> {
    if (this.closed) throw new Error(AppText.t('任务中心正在关闭'));
    const repo = await this.git.root(this.workspace());
    if (this.closed) throw new Error(AppText.t('任务中心正在关闭'));
    if (expectedRepo !== undefined && expectedRepo !== repo) throw new Error(AppText.t('当前项目已变化，请刷新任务中心'));
    const registryKey = process.platform === 'win32' ? repo.toLowerCase() : repo;
    const existing = this.projects.get(registryKey);
    if (existing !== undefined) return existing;
    const pending = this.pending.get(registryKey);
    if (pending !== undefined) return pending;
    const creation = Promise.resolve().then(() => {
      if (this.closed) throw new Error(AppText.t('任务中心正在关闭'));
      const key = createHash('sha256').update(process.platform === 'win32' ? repo.toLowerCase() : repo).digest('hex').slice(0, 24);
      const project = new DeliveryProject(repo, join(this.directory, key), this.ports, this.factory, this.capacity, this.validationCapacity, (params) => this.notify('delivery.changed', params));
      this.projects.set(registryKey, project);
      return project;
    }).finally(() => { this.pending.delete(registryKey); });
    this.pending.set(registryKey, creation);
    return creation;
  }

  public async close(): Promise<void> {
    this.closed = true;
    await Promise.allSettled([...this.pending.values()]);
    await Promise.all([...this.projects.values()].map((project) => project.close()));
  }
}
