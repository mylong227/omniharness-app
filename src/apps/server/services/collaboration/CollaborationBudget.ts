import { randomUUID } from 'node:crypto';
import type { ModelOutput, ModelRequest } from '../../../../host/kernel/contracts.ts';
import type { CollaborationState } from '../../../../types/delivery/CollaborationState.ts';
import type { CollaborationAccount } from '../../../../types/delivery/CollaborationAccount.ts';
import { CollaborationStore } from './CollaborationStore.ts';
import { CollaborationAccess } from './CollaborationAccess.ts';
import { CollaborationInput } from './CollaborationInput.ts';

/** The money ledger is independent of the legacy token quota display. Amounts use millionths. */
export class CollaborationBudget {
  public constructor(private readonly store: CollaborationStore, private readonly access: CollaborationAccess, private readonly projectId: string) {}
  public configure(actor: string, input: Record<string, unknown>, version: number): void {
    this.access.assert(actor, 'budget');
    this.store.change((state) => {
      const currency = CollaborationInput.text(input['currency'] ?? state.settings.currency, 'currency', 3);
      if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Currency must be an ISO currency code');
      if (currency !== state.settings.currency && (state.charges.length > 0 || state.accounts.length > 0)) throw new Error('Cannot change currency after accounting begins');
      const timeZone = CollaborationInput.text(input['timeZone'] ?? state.settings.timeZone, 'time zone', 100);
      new Intl.DateTimeFormat('en', { timeZone }).format();
      if (timeZone !== state.settings.timeZone && state.charges.length > 0) throw new Error('Cannot change time zone with existing charges');
      state.settings.currency = currency; state.settings.timeZone = timeZone;
      state.settings.organizationLimitMicros = CollaborationInput.integer(input['organizationLimitMicros'] ?? state.settings.organizationLimitMicros, 'organization limit', 1);
      const projectLimit = CollaborationInput.integer(input['projectLimitMicros'] ?? state.settings.projectLimits[this.projectId] ?? state.settings.projectLimitMicros, 'project limit', 1);
      state.settings.projectLimits[this.projectId] = projectLimit;
      if (input['orderId'] !== undefined) {
        const order = state.orders.find((item) => item.id === input['orderId'] && item.projectId === this.projectId); if (!order) throw new Error('Delivery budget is outside this project');
        const account = state.accounts.find((item) => item.scope === 'order' && item.ownerId === (order.parentId ?? order.id)); if (!account) throw new Error('Delivery account missing');
        const before = account.limitMicros;
        account.limitMicros = CollaborationInput.integer(input['orderLimitMicros'], 'delivery budget limit', 1);
        this.access.audit(state, actor, 'budget.delivery', order.id, JSON.stringify({ before, after: account.limitMicros, reason: input['reason'] }));
      }
      if (input['model'] !== undefined) {
        const model = CollaborationInput.text(input['model'], 'model', 200);
        const previous = state.settings.prices.find((item) => item.model === model);
        const price = { model, input: CollaborationInput.integer(input['inputPrice'], 'input price per million tokens'), output: CollaborationInput.integer(input['outputPrice'], 'output price per million tokens'), version: (previous?.version ?? 0) + 1 };
        state.settings.prices = [...state.settings.prices.filter((item) => item.model !== model), price];
      }
      for (const account of state.accounts) {
        if (account.period !== this.period(state.settings.timeZone)) continue;
        if (account.scope === 'organization') account.limitMicros = state.settings.organizationLimitMicros;
        if (account.scope === 'project' && account.ownerId === this.projectId) account.limitMicros = projectLimit;
      }
      this.access.audit(state, actor, 'budget.configure', 'project', CollaborationInput.text(input['reason'] ?? 'Initial budget configuration', 'reason', 500));
    }, version);
  }
  public reserve(actor: string, orderId: string, model: string, request: ModelRequest, phase: string): string {
    this.access.assert(actor, 'run');
    const id = randomUUID();
    this.store.change((state) => {
      const order = state.orders.find((item) => item.id === orderId);
      if (!order || order.projectId !== this.projectId) throw new Error('Delivery not found');
      const price = state.settings.prices.find((item) => item.model === model);
      if (!price) throw new Error('Budget blocked: configure input/output prices for model ' + model);
      const output = CollaborationInput.integer(request.maxOutputTokens ?? 2048, 'maximum output tokens', 1, 131072);
      const input = Buffer.byteLength(JSON.stringify(request), 'utf8') + 4096;
      const amount = this.cost(input, output, price.input, price.output);
      const period = this.period(state.settings.timeZone);
      const root = order.parentId ?? order.id;
      const accounts = [this.account(state, 'organization', 'organization', period, state.settings.organizationLimitMicros), this.account(state, 'project', this.projectId, period, state.settings.projectLimits[this.projectId] ?? state.settings.projectLimitMicros), ...state.accounts.filter((item) => item.scope === 'order' && item.ownerId === root)];
      if (accounts.length !== 3) throw new Error('Delivery budget is not configured');
      const taskId = phase.split('#')[1];
      if (taskId) {
        const task = order.tasks.find((item) => item.id === taskId); if (!task) throw new Error('Task budget scope missing');
        const taskOwner = root + ':' + taskId;
        let account = state.accounts.find((item) => item.scope === 'task' && item.ownerId === taskOwner);
        if (!account) { account = { id: 'task:' + taskOwner, scope: 'task', ownerId: taskOwner, period: 'lifetime', limitMicros: task.budgetMicros ?? accounts[2]!.limitMicros, spentMicros: 0, reservedMicros: 0 }; state.accounts.push(account); }
        accounts.push(account);
      }
      if (accounts.some((item) => item.spentMicros + item.reservedMicros + amount > item.limitMicros)) throw new Error('Budget exhausted; existing work is preserved');
      if (phase.startsWith('repair')) {
        const chainIds = state.orders.filter((item) => (item.parentId ?? item.id) === root).map((item) => item.id);
        const used = state.charges.filter((item) => chainIds.includes(item.orderId) && item.phase.startsWith('repair') && item.status !== 'released').reduce((sum, item) => sum + (item.actualMicros ?? item.reservedMicros), 0);
        const policy = state.orders.find((item) => item.id === root)?.repair;
        if (!policy?.enabled || used + amount > policy.budgetMicros) throw new Error('Repair budget exhausted');
      }
      for (const account of accounts) account.reservedMicros += amount;
      state.charges.push({ id, orderId, actorId: actor, model, accountIds: accounts.map((item) => item.id), phase, reservedMicros: amount, price: { input: price.input, output: price.output, version: price.version }, status: 'reserved', createdAt: new Date().toISOString() });
    });
    return id;
  }
  public complete(id: string, output: ModelOutput): void {
    const usage = output.usage;
    if (!usage || usage.estimated === true || usage.promptTokens === undefined || usage.completionTokens === undefined) { this.unknown(id); return; }
    this.store.change((state) => {
      const charge = state.charges.find((item) => item.id === id);
      if (!charge || charge.status === 'settled' || charge.status === 'released') return;
      const input = CollaborationInput.integer(usage.promptTokens, 'reported input tokens');
      const outputTokens = CollaborationInput.integer(usage.completionTokens, 'reported output tokens');
      this.settle(state, id, this.cost(input, outputTokens, charge.price.input, charge.price.output), 'provider usage');
    });
  }
  public unknown(id: string): void {
    this.store.change((state) => { const row = state.charges.find((item) => item.id === id); if (row?.status === 'reserved') row.status = 'unknown'; });
  }
  public reconcile(actor: string, id: string, amount: number, receipt: string, version: number): void {
    this.access.assert(actor, 'budget');
    CollaborationInput.integer(amount, 'confirmed charge');
    const charge = this.store.read().charges.find((item) => item.id === id);
    if (!charge || !this.store.read().orders.some((item) => item.id === charge.orderId && item.projectId === this.projectId)) throw new Error('Charge is outside this project');
    this.store.change((state) => { this.settle(state, id, amount, CollaborationInput.text(receipt, 'billing evidence', 1000)); this.access.audit(state, actor, 'budget.reconcile', id, receipt); }, version);
  }
  public addOrder(state: CollaborationState, orderId: string, limitMicros: number): void {
    state.accounts.push({ id: 'order:' + orderId, scope: 'order', ownerId: orderId, period: 'lifetime', limitMicros: CollaborationInput.integer(limitMicros, 'delivery budget', 1), spentMicros: 0, reservedMicros: 0 });
  }
  private settle(state: CollaborationState, id: string, amount: number, receipt: string): void {
    const charge = state.charges.find((item) => item.id === id);
    if (!charge) throw new Error('Charge not found');
    if (charge.status === 'settled' || charge.status === 'released') {
      if (charge.actualMicros !== amount) throw new Error('Charge already reconciled with a different amount');
      return;
    }
    for (const id of charge.accountIds) {
      const account = state.accounts.find((item) => item.id === id);
      if (!account || account.reservedMicros < charge.reservedMicros) throw new Error('Ledger reservation mismatch');
      account.reservedMicros -= charge.reservedMicros;
      account.spentMicros += amount;
      CollaborationInput.integer(account.spentMicros, 'settled balance');
    }
    charge.actualMicros = amount; charge.status = amount === 0 ? 'released' : 'settled'; charge.receipt = receipt;
    if (charge.phase.startsWith('repair')) { const order = state.orders.find((item) => item.id === charge.orderId); const root = state.orders.find((item) => item.id === (order?.parentId ?? order?.id)); if (root) root.repair.spentMicros += amount; }
  }
  private cost(input: number, output: number, inputPrice: number, outputPrice: number): number {
    return CollaborationInput.integer(Math.ceil((input * inputPrice + output * outputPrice) / 1_000_000), 'request cost');
  }
  private period(timeZone: string): string {
    const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    return parts.find((item) => item.type === 'year')!.value + '-' + parts.find((item) => item.type === 'month')!.value;
  }
  private account(state: CollaborationState, scope: 'organization' | 'project', ownerId: string, period: string, limitMicros: number): CollaborationAccount {
    const id = scope + ':' + (scope === 'project' ? ownerId + ':' : '') + period;
    let account = state.accounts.find((item) => item.id === id);
    if (!account) { account = { id, scope, ownerId, period, limitMicros, spentMicros: 0, reservedMicros: 0 }; state.accounts.push(account); }
    return account;
  }
}
