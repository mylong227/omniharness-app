import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { ModelPort } from '../../../../host/kernel/contracts.ts';
import { SecretRedactor } from '../../../../host/kernel/util.ts';
import type { CollaborationSnapshot } from '../../../../types/delivery/CollaborationSnapshot.ts';
import type { CollaborationReply } from '../../../../types/delivery/CollaborationReply.ts';
import type { DeliveryRuntimeFactory } from '../delivery/DeliveryRuntimeFactory.ts';
import { DeliveryProject } from '../delivery/DeliveryProject.ts';
import { DeliveryGit } from '../delivery/DeliveryGit.ts';
import { CollaborationStore } from './CollaborationStore.ts';
import { CollaborationAccess } from './CollaborationAccess.ts';
import { CollaborationRepositories } from './CollaborationRepositories.ts';
import { CollaborationBudget } from './CollaborationBudget.ts';
import { CollaborationPlans } from './CollaborationPlans.ts';
import { CollaborationExecution } from './CollaborationExecution.ts';
import { CollaborationPullRequests } from './CollaborationPullRequests.ts';
import { CollaborationRepairs } from './CollaborationRepairs.ts';
import { CollaborationTeamGateway } from './CollaborationTeamGateway.ts';
import { CollaborationInput } from './CollaborationInput.ts';
import { CollaborationReferences } from './CollaborationReferences.ts';
import { DeliveryCapacity } from '../delivery/DeliveryCapacity.ts';

/** Project facade: the private owner RPC and the member gateway share business rules, not credentials. */
export class CollaborationService {
  private readonly projectId: string;
  private readonly access: CollaborationAccess;
  private readonly repositories: CollaborationRepositories;
  private readonly budget: CollaborationBudget;
  private readonly plans: CollaborationPlans;
  private readonly execution: CollaborationExecution;
  private readonly pulls: CollaborationPullRequests;
  private readonly repairs: CollaborationRepairs;
  private readonly gateway: CollaborationTeamGateway;
  private readonly references: CollaborationReferences;
  public constructor(private readonly root: string, directory: string, private readonly store: CollaborationStore, private readonly runtime: (model?: ModelPort) => DeliveryRuntimeFactory, project: (repo: string, scope: string, factory: () => DeliveryRuntimeFactory) => Promise<DeliveryProject>, checksCapacity = new DeliveryCapacity(1)) {
    this.projectId = createHash('sha256').update(process.platform === 'win32' ? root.toLowerCase() : root).digest('hex').slice(0, 24);
    const git = new DeliveryGit(join(directory, 'indices'));
    this.access = new CollaborationAccess(store);
    this.repositories = new CollaborationRepositories(store, this.access, git, this.projectId);
    this.references = new CollaborationReferences(this.repositories, this.access, git);
    this.budget = new CollaborationBudget(store, this.access, this.projectId);
    this.plans = new CollaborationPlans(store, this.access, this.budget, this.projectId);
    this.execution = new CollaborationExecution(store, this.access, this.budget, this.repositories, git, runtime, project, this.projectId, checksCapacity, directory);
    this.pulls = new CollaborationPullRequests(store, this.access, this.repositories, this.execution, git);
    this.repairs = new CollaborationRepairs(store, this.access, this.plans, this.execution);
    this.gateway = new CollaborationTeamGateway(this.access, (actor, input) => this.dispatch(actor, input));
    this.recover();
  }
  public async dispatch(actor: string, input: Record<string, unknown>): Promise<CollaborationReply> {
    try {
      this.access.assert(actor, 'read');
      const op = CollaborationInput.text(input['op'], 'operation', 80);
      let result: unknown;
      const id = (): string => CollaborationInput.text(input['id'], 'id', 100);
      const version = (): number => CollaborationInput.integer(input['version'], 'state version', 1);
      const orderVersion = (): number => CollaborationInput.integer(input['orderVersion'], 'delivery version', 1);
      switch (op) {
        case 'snapshot': break;
        case 'repository.add': result = await this.repositories.register(actor, input, version()); break;
        case 'repository.update': result = await this.repositories.update(actor, id(), input, version()); this.pulls.disconnect(actor, id()); break;
        case 'repository.deactivate': this.repositories.get(id()); this.repositories.deactivate(actor, id(), version()); break;
        case 'delivery.create': result = this.plans.create(actor, input, version(), await this.references.capture(actor, input)); break;
        case 'delivery.plan': result = this.plans.save(actor, id(), input, orderVersion()); break;
        case 'delivery.start': result = this.execution.start(actor, id(), orderVersion()); break;
        case 'delivery.pause': this.execution.pause(actor, id()); break;
        case 'delivery.stop': await this.execution.stop(actor, id()); break;
        case 'delivery.integrate': result = this.execution.integrate(actor, id(), orderVersion()); break;
        case 'delivery.accept': await this.execution.accept(actor, id(), CollaborationInput.text(input['snapshot'], 'snapshot', 100)); break;
        case 'delivery.inspect': result = await this.execution.inspect(actor, id(), CollaborationInput.text(input['taskId'], 'task id', 48)); break;
        case 'delivery.archive': await this.execution.archive(actor, id(), input['discard'] === true && input['confirmed'] === true); break;
        case 'repair.trigger': result = await this.repairs.trigger(actor, id(), CollaborationInput.text(input['evidence'], 'failure evidence', 12000), input['authorized'] === true); break;
        case 'budget.configure': this.budget.configure(actor, input, version()); break;
        case 'budget.reconcile': this.budget.reconcile(actor, id(), CollaborationInput.integer(input['amountMicros'], 'actual amount'), CollaborationInput.text(input['receipt'], 'billing receipt', 1000), version()); break;
        case 'member.invite': result = this.access.invite(actor, input, version()); break;
        case 'member.revoke': this.access.revoke(actor, id(), version()); break;
        case 'team.start': {
          if (this.access.assert(actor, 'members').role !== 'owner') throw new Error('Only the workstation owner may start the member listener');
          if (this.store.read().settings.team.enabled && this.gateway.url() === null) throw new Error('A member listener is already serving another project on this workstation');
          const url = await this.gateway.start(CollaborationInput.integer(input['port'] ?? 0, 'team port', 0, 65535), typeof input['webRoot'] === 'string' ? input['webRoot'] : undefined);
          this.store.change((state) => { state.settings.team = { enabled: true, host: '127.0.0.1', port: Number(new URL(url).port) }; this.access.audit(state, actor, 'team.start', this.projectId, url); }); result = { url }; break;
        }
        case 'team.stop': if (this.access.assert(actor, 'members').role !== 'owner') throw new Error('Only the workstation owner may stop the listener'); await this.gateway.close(); this.store.change((state) => { state.settings.team.enabled = false; }); break;
        case 'github.connect': await this.pulls.connect(actor, id(), CollaborationInput.text(input['token'], 'GitHub token', 1000)); break;
        case 'github.disconnect': this.pulls.disconnect(actor, id()); break;
        case 'pr.preview': result = await this.pulls.preview(actor, id(), CollaborationInput.text(input['repositoryId'], 'repository id', 100)); break;
        case 'pr.publish': result = await this.pulls.publish(actor, id(), CollaborationInput.text(input['snapshot'], 'snapshot', 100), { push: input['authorizePush'] === true, create: input['authorizeCreate'] === true, ready: input['ready'] === true }); break;
        case 'pr.sync': result = await this.pulls.sync(actor, id()); break;
        case 'pr.merge': result = await this.pulls.merge(actor, id(), CollaborationInput.text(input['head'], 'expected PR head', 100), input['authorized'] === true); break;
        default: throw new Error('Unknown collaboration operation');
      }
      return { snapshot: await this.snapshot(actor), ...(result === undefined ? {} : { result }) };
    } catch (error) { throw new Error(SecretRedactor.redactText(error instanceof Error ? error.message : String(error))); }
  }
  public async snapshot(actor: string): Promise<CollaborationSnapshot> {
    const member = this.access.assert(actor, 'read');
    const all = member.role === 'owner' || member.role === 'admin';
    for (const order of this.store.read().orders.filter((item) => item.projectId === this.projectId && (all || [...item.tasks.map((task) => task.repositoryId), ...item.readRepositoryIds].every((id) => member.repositoryIds.includes(id))))) await this.execution.refresh(order.id);
    const state = this.store.read();
    const allRepositories = member.role === 'owner' || member.role === 'admin';
    const permitted = state.repositories.filter((item) => item.projectId === this.projectId && (allRepositories || member.repositoryIds.includes(item.id)));
    const permittedIds = new Set(permitted.map((item) => item.id));
    state.repositories = permitted;
    state.orders = state.orders.filter((item) => item.projectId === this.projectId && item.tasks.every((task) => permittedIds.has(task.repositoryId)) && item.readRepositoryIds.every((id) => permittedIds.has(id)) && item.repositories.every((repo) => permittedIds.has(repo.id)));
    const orderIds = new Set(state.orders.map((item) => item.id));
    this.pulls.refresh(actor, orderIds);
    const money = member.role === 'owner' || member.role === 'budget';
    if (member.role === 'budget') {
      const ids = new Set(this.store.read().orders.filter((item) => item.projectId === this.projectId).map((item) => item.id));
      state.charges = state.charges.filter((item) => ids.has(item.orderId));
      state.accounts = state.accounts.filter((item) => item.scope === 'project' ? item.ownerId === this.projectId : item.scope === 'organization' || ids.has(item.ownerId) || item.scope === 'task' && ids.has(item.ownerId.split(':')[0]!));
    } else {
      state.charges = state.charges.filter((item) => orderIds.has(item.orderId));
      state.accounts = state.accounts.filter((item) => item.scope === 'order' ? orderIds.has(item.ownerId) : item.scope === 'task' ? orderIds.has(item.ownerId.split(':')[0]!) : money && (item.scope === 'organization' || item.ownerId === this.projectId));
    }
    state.pullRequests = state.pullRequests.filter((item) => orderIds.has(item.orderId));
    state.members = state.members.filter((item) => allRepositories || item.id === actor).map((item) => ({ ...item, tokenHash: '' }));
    state.operations = [];
    state.audit = allRepositories ? state.audit.filter((item) => item.actorId === actor || orderIds.has(item.target) || permittedIds.has(item.target)).slice(-200) : [];
    if (!money) { state.settings.organizationLimitMicros = 0; state.settings.projectLimitMicros = 0; state.settings.projectLimits = {}; }
    else state.settings.projectLimitMicros = state.settings.projectLimits[this.projectId] ?? state.settings.projectLimitMicros;
    const snapshots = Object.fromEntries(state.orders.map((item) => [item.id, this.execution.snapshot(item)]));
    return { repo: this.root, projectId: this.projectId, actorId: actor, model: this.runtime().model.name, data: state, snapshots, connections: permitted.filter((item) => this.pulls.connected(item.id)).map((item) => item.id), teamUrl: this.gateway.url(), actions: this.access.actions(actor) };
  }
  public async close(): Promise<void> { const listening = this.gateway.url() !== null; await this.gateway.close(); if (listening) this.store.change((state) => { state.settings.team.enabled = false; }); await this.pulls.close(); await this.execution.close(); }
  private recover(): void {
    this.store.change((state) => {
      const ids = new Set(state.orders.filter((item) => item.projectId === this.projectId).map((item) => item.id));
      for (const order of state.orders) if (ids.has(order.id) && ['running', 'paused'].includes(order.status)) { order.status = 'needs_attention'; order.error = 'Workstation process ended; review preserved work before continuing'; order.version++; for (const task of order.tasks) if (task.status === 'running') task.status = 'interrupted'; }
      for (const charge of state.charges) if (ids.has(charge.orderId) && charge.status === 'reserved') charge.status = 'unknown';
      for (const pull of state.pullRequests) if (ids.has(pull.orderId) && pull.status === 'publishing') pull.status = 'unknown';
    });
  }
}
