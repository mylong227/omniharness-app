import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { CollaborationState } from '../../../../types/delivery/CollaborationState.ts';
import type { CollaborationMember } from '../../../../types/delivery/CollaborationMember.ts';
import { CollaborationStore } from './CollaborationStore.ts';
import { CollaborationInput } from './CollaborationInput.ts';

/** Member identities belong to the collaboration gateway, not the legacy serve token. */
export class CollaborationAccess {
  public constructor(private readonly store: CollaborationStore) {}
  public authenticate(token: string): string {
    if (token.length < 32 || token.length > 256) throw new Error('Member authentication required');
    const hash = this.digest(token);
    const member = this.store.read().members.find((item) => item.tokenHash.length === hash.length && timingSafeEqual(Buffer.from(item.tokenHash), Buffer.from(hash)));
    if (member === undefined) throw new Error('Member authentication required');
    this.assert(member.id, 'read');
    return member.id;
  }
  public assert(actor: string, action: string, repositoryIds: readonly string[] = []): CollaborationMember {
    const member = this.store.read().members.find((item) => item.id === actor && item.active);
    if (member === undefined || (member.expiresAt !== undefined && Date.parse(member.expiresAt) <= Date.now())) throw new Error('Member permission revoked or expired');
    const actions = this.granted(member.role);
    if (!actions.includes('*') && !actions.includes(action)) throw new Error('Permission denied: ' + action);
    if (member.role !== 'owner' && member.role !== 'admin' && repositoryIds.some((id) => !member.repositoryIds.includes(id))) throw new Error('Repository permission denied');
    return member;
  }
  public actions(actor: string): string[] { return this.granted(this.assert(actor, 'read').role); }
  public invite(actor: string, input: Record<string, unknown>, version: number): { id: string; token: string } {
    this.assert(actor, 'members');
    const role = CollaborationInput.text(input['role'], 'role') as CollaborationMember['role'];
    if (!['admin', 'developer', 'reviewer', 'observer', 'budget'].includes(role)) throw new Error('Invalid invite role');
    if (role === 'admin' && this.assert(actor, 'members').role !== 'owner') throw new Error('Only owner may grant admin');
    const token = randomBytes(32).toString('base64url');
    const id = randomUUID();
    const repositoryIds = CollaborationInput.strings(input['repositoryIds'] ?? [], 'repository scope');
    this.store.change((state) => {
      if (repositoryIds.some((repo) => !state.repositories.some((item) => item.id === repo && item.active))) throw new Error('Unknown repository scope');
      state.members.push({ id, name: CollaborationInput.text(input['name'], 'member name', 100), role, repositoryIds, active: true, tokenHash: this.digest(token), expiresAt: new Date(Date.now() + CollaborationInput.integer(input['days'] ?? 7, 'invitation days', 1, 365) * 86400000).toISOString() });
      this.audit(state, actor, 'member.invite', id, role);
    }, version);
    return { id, token };
  }
  public revoke(actor: string, id: string, version: number): void {
    this.assert(actor, 'members');
    this.store.change((state) => {
      const member = state.members.find((item) => item.id === id);
      if (!member || member.role === 'owner' || id === actor) throw new Error('Cannot revoke owner or current member');
      if (member.role === 'admin' && state.members.find((item) => item.id === actor)?.role !== 'owner') throw new Error('Only owner may revoke admin');
      member.active = false;
      this.audit(state, actor, 'member.revoke', id, 'revoked');
    }, version);
  }
  public audit(state: CollaborationState, actorId: string, action: string, target: string, detail: string): void {
    state.audit.push({ id: randomUUID(), actorId, action, target, detail: detail.slice(0, 1000), time: new Date().toISOString() });
  }
  private digest(value: string): string { return createHash('sha256').update(value).digest('hex'); }
  private granted(role: CollaborationMember['role']): string[] {
    return { owner: ['*'], admin: ['read', 'run', 'repositories', 'members', 'publish'], developer: ['read', 'run', 'publish'], reviewer: ['read', 'approve'], observer: ['read'], budget: ['read', 'budget'] }[role];
  }
}
