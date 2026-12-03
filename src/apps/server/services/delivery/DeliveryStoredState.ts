import { AppText } from '../../../i18n/AppText.ts';
import { isAbsolute } from 'node:path';
import type { DeliveryOrder } from '../../../../types/delivery/DeliveryOrder.ts';
import { DeliveryInput } from './DeliveryInput.ts';

/** Persisted state is an untrusted boundary; malformed records are preserved and rejected. */
export class DeliveryStoredState {
  private constructor() {}
  public static parse(value: unknown): { schema: 1; sequence: number; orders: DeliveryOrder[] } {
    const root = DeliveryInput.record(value);
    this.assert(root['schema'] === 1 && this.integer(root['sequence'], 0) && Array.isArray(root['orders']));
    const orders = root['orders'] as unknown[];
    const ids = new Set<string>();
    for (const value of orders) {
      const order = DeliveryInput.record(value);
      const id = DeliveryInput.text(order['id'], AppText.t('交付单标识'), 100);
      this.assert(/^[a-zA-Z0-9_-]+$/.test(id) && !ids.has(id)); ids.add(id);
      this.assert(isAbsolute(DeliveryInput.text(order['repo'], AppText.t('仓库'), 4096)) && this.hash(order['base']));
      this.assert(this.integer(order['planVersion'], 1) && this.integer(order['version'], 1));
      for (const key of ['requestId', 'title', 'goal', 'createdAt', 'updatedAt']) DeliveryInput.text(order[key], key);
      DeliveryInput.strings(order['acceptance'], AppText.t('验收项')); DeliveryInput.checks(order['checks']); DeliveryInput.concurrency(order['concurrency']);
      this.assert(['draft', 'running', 'paused', 'needs_attention', 'awaiting_acceptance', 'accepted', 'archived'].includes(String(order['status'])));
      this.tasks(order['tasks']);
      this.assert(Array.isArray(order['plans']));
      const versions = new Set<number>();
      for (const raw of order['plans'] as unknown[]) {
        const plan = DeliveryInput.record(raw); const version = plan['version'];
        this.assert(this.integer(version, 1) && Number(version) < Number(order['planVersion']) && !versions.has(Number(version))); versions.add(Number(version)); this.tasks(plan['tasks']);
      }
      if (order['candidate'] !== undefined) {
        const candidate = DeliveryInput.record(order['candidate']);
        DeliveryInput.text(candidate['workspace'], AppText.t('候选工作树'), 4096); DeliveryInput.text(candidate['branch'], AppText.t('候选分支'), 200);
        this.assert(candidate['commit'] === '' || this.hash(candidate['commit'])); this.evidence(candidate['evidence']); this.findings(candidate['findings']);
      }
    }
    return value as { schema: 1; sequence: number; orders: DeliveryOrder[] };
  }
  private static tasks(value: unknown): void {
    this.assert(Array.isArray(value));
    const rows = value as unknown[];
    if (rows.length > 0) DeliveryInput.tasks(rows);
    for (const raw of rows) {
      const task = DeliveryInput.record(raw);
      this.assert(['pending', 'queued', 'running', 'ready', 'integrated', 'failed', 'canceled', 'interrupted', 'blocked'].includes(String(task['status'])) && Array.isArray(task['attempts']));
      for (const rawAttempt of task['attempts'] as unknown[]) {
        const attempt = DeliveryInput.record(rawAttempt);
        for (const key of ['id', 'sessionId', 'model', 'startedAt']) DeliveryInput.text(attempt[key], key, 300);
        this.assert(['running', 'ready', 'failed', 'canceled', 'interrupted'].includes(String(attempt['status'])) && ['preparing', 'implementing', 'verifying', 'reviewing', 'finished'].includes(String(attempt['phase'])));
        const inputs = DeliveryInput.record(attempt['inputs']); this.assert(Object.values(inputs).every((input) => this.hash(input)));
        for (const key of ['revision', 'artifact', 'reviewRevision']) this.assert(attempt[key] === undefined || this.hash(attempt[key]));
        this.evidence(attempt['evidence']); this.findings(attempt['findings']);
      }
    }
  }
  private static evidence(value: unknown): void {
    this.assert(Array.isArray(value));
    for (const raw of value as unknown[]) {
      const item = DeliveryInput.record(raw);
      this.assert(typeof item['id'] === 'string' && /^[a-f0-9-]{36}$/.test(item['id']) && this.hash(item['revision']));
      for (const key of ['name', 'attemptId', 'command', 'cwd', 'node', 'executable', 'startedAt', 'endedAt']) DeliveryInput.text(item[key], key, 16000);
      this.assert(typeof item['output'] === 'string' && typeof item['outputTruncated'] === 'boolean' && (item['exitCode'] === null || Number.isInteger(item['exitCode'])) && ['passed', 'failed', 'canceled', 'stale'].includes(String(item['status'])));
    }
  }
  private static findings(value: unknown): void {
    this.assert(Array.isArray(value));
    for (const raw of value as unknown[]) {
      const item = DeliveryInput.record(raw);
      for (const key of ['id', 'path', 'message', 'evidence']) DeliveryInput.text(item[key], key, 4000);
      this.assert(this.hash(item['revision']) && this.integer(item['line'], 1) && ['P0', 'P1', 'P2', 'P3'].includes(String(item['severity'])) && ['open', 'dismissed', 'accepted'].includes(String(item['status'])));
    }
  }
  private static hash(value: unknown): boolean { return typeof value === 'string' && /^[a-f0-9]{40,64}$/.test(value); }
  private static integer(value: unknown, min: number): boolean { return Number.isSafeInteger(value) && Number(value) >= min; }
  private static assert(condition: boolean): void { if (!condition) throw new Error(AppText.t('交付台账损坏或版本不支持，已保留原文件')); }
}
