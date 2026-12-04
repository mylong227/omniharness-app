import type { CollaborationState } from '../../../../types/delivery/CollaborationState.ts';
import { CollaborationInput } from './CollaborationInput.ts';

/** Fail closed on damaged or future data, before any accounting or permission decision. */
export class CollaborationStateValidator {
  public static validate(value: unknown): CollaborationState {
    const parsed = CollaborationInput.record(value);
    if (parsed['schema'] !== 2) throw new Error('Unsupported collaboration state schema');
    CollaborationInput.integer(parsed['version'], 'state version', 1);
    for (const key of ['repositories', 'orders', 'members', 'accounts', 'charges', 'pullRequests', 'audit', 'operations']) {
      if (!Array.isArray(parsed[key])) throw new Error('Malformed collaboration state: ' + key);
    }
    const state = parsed as unknown as CollaborationState;
    const settings = CollaborationInput.record(state.settings);
    if (!/^[A-Z]{3}$/.test(CollaborationInput.text(settings['currency'], 'currency', 3))) throw new Error('Malformed currency');
    new Intl.DateTimeFormat('en', { timeZone: CollaborationInput.text(settings['timeZone'], 'time zone') }).format();
    for (const key of ['organizationLimitMicros', 'projectLimitMicros']) CollaborationInput.integer(settings[key], key, 1);
    for (const amount of Object.values(CollaborationInput.record(settings['projectLimits']))) CollaborationInput.integer(amount, 'project limit', 1);
    if (!Array.isArray(settings['prices']) || typeof settings['authorCannotApprove'] !== 'boolean') throw new Error('Malformed price settings');
    for (const price of state.settings.prices) {
      CollaborationInput.text(price.model, 'price model');
      for (const amount of [price.input, price.output]) CollaborationInput.integer(amount, 'price');
      CollaborationInput.integer(price.version, 'price version', 1);
    }
    const team = CollaborationInput.record(settings['team']);
    if (typeof team['enabled'] !== 'boolean' || team['host'] !== '127.0.0.1') throw new Error('Malformed team listener');
    CollaborationInput.integer(team['port'], 'team port', 0, 65535);
    for (const rows of [state.repositories, state.orders, state.members, state.accounts, state.charges, state.pullRequests, state.audit]) {
      const ids = rows.map((row) => CollaborationInput.text(row.id, 'record id'));
      if (new Set(ids).size !== ids.length) throw new Error('Duplicate persisted record id');
    }
    for (const repo of state.repositories) {
      CollaborationInput.text(repo.path, 'repository path'); CollaborationInput.text(repo.projectId, 'repository project');
      CollaborationInput.text(repo.target, 'target'); CollaborationInput.text(repo.name, 'repository name');
      if (typeof repo.active !== 'boolean' || !Array.isArray(repo.checks)) throw new Error('Malformed repository');
    }
    for (const member of state.members) {
      this.choice(member.role, ['owner', 'admin', 'developer', 'reviewer', 'observer', 'budget'], 'role');
      if (typeof member.active !== 'boolean' || !Array.isArray(member.repositoryIds) || !member.repositoryIds.every((id) => typeof id === 'string') || typeof member.tokenHash !== 'string' || (member.tokenHash !== '' && !/^[a-f0-9]{64}$/.test(member.tokenHash))) throw new Error('Malformed member');
      if (member.expiresAt !== undefined && !Number.isFinite(Date.parse(member.expiresAt))) throw new Error('Malformed member expiry');
    }
    if (!state.members.some((member) => member.role === 'owner' && member.active)) throw new Error('Organization requires an owner');
    for (const account of state.accounts) {
      this.choice(account.scope, ['organization', 'project', 'order', 'task'], 'account scope');
      for (const amount of [account.limitMicros, account.spentMicros, account.reservedMicros]) CollaborationInput.integer(amount, 'account amount');
    }
    for (const charge of state.charges) {
      this.choice(charge.status, ['reserved', 'unknown', 'settled', 'released'], 'charge status');
      CollaborationInput.integer(charge.reservedMicros, 'charge reservation');
      if (charge.actualMicros !== undefined) CollaborationInput.integer(charge.actualMicros, 'actual charge');
      if (!Array.isArray(charge.accountIds) || ![3, 4].includes(charge.accountIds.length) || new Set(charge.accountIds).size !== charge.accountIds.length || charge.accountIds.some((id) => !state.accounts.some((item) => item.id === id))) throw new Error('Malformed charge accounts');
      for (const amount of [charge.price.input, charge.price.output, charge.price.version]) CollaborationInput.integer(amount, 'charge price');
    }
    for (const account of state.accounts) {
      const charges = state.charges.filter((item) => item.accountIds.includes(account.id));
      const reserved = charges.filter((item) => item.status === 'reserved' || item.status === 'unknown').reduce((sum, item) => sum + item.reservedMicros, 0);
      const spent = charges.filter((item) => item.status === 'settled').reduce((sum, item) => sum + (item.actualMicros ?? 0), 0);
      if (!Number.isSafeInteger(reserved) || !Number.isSafeInteger(spent) || account.reservedMicros !== reserved || account.spentMicros !== spent) throw new Error('Ledger balances do not match charge receipts');
    }
    for (const order of state.orders) {
      CollaborationInput.text(order.projectId, 'delivery project'); CollaborationInput.integer(order.version, 'delivery version', 1);
      this.choice(order.status, ['draft', 'running', 'paused', 'needs_attention', 'awaiting_acceptance', 'accepted', 'archived'], 'delivery status');
      if (!Array.isArray(order.tasks) || order.tasks.length < 1 || order.tasks.length > 5 || !Array.isArray(order.candidates) || !Array.isArray(order.candidateHistory) || !Array.isArray(order.approvals) || !Array.isArray(order.readRepositoryIds) || !Array.isArray(order.acceptance)) throw new Error('Malformed delivery');
      for (const key of ['references', 'repositories', 'baseCandidates', 'taskHistory', 'diagnoses', 'jointChecks', 'jointEvidence'] as const) if (!Array.isArray(order[key])) throw new Error('Malformed delivery ' + key);
      CollaborationInput.integer(order.concurrency, 'concurrency', 1, 3);
      for (const task of order.tasks) {
        this.choice(task.status, ['pending', 'running', 'ready', 'failed', 'blocked', 'canceled', 'interrupted'], 'task status');
        if (!Array.isArray(task.dependencies) || !Array.isArray(task.acceptance)) throw new Error('Malformed task');
        CollaborationInput.record(task.consumed);
      }
      const repair = CollaborationInput.record(order.repair);
      if (typeof repair['enabled'] !== 'boolean') throw new Error('Malformed repair policy');
      for (const key of ['rounds', 'maxRounds', 'budgetMicros', 'spentMicros', 'repeated']) CollaborationInput.integer(repair[key], key);
    }
    return state;
  }
  private static choice(value: unknown, choices: string[], name: string): void { if (typeof value !== 'string' || !choices.includes(value)) throw new Error('Malformed ' + name); }
}
