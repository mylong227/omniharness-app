import { AppText } from '../../../i18n/AppText.ts';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DeliveryOrder } from '../../../../types/delivery/DeliveryOrder.ts';
import { DeliveryStoredState } from './DeliveryStoredState.ts';
import { FileLock } from '../../../../host/kernel/util.ts';

/** A single-writer durable snapshot: state and sequence are committed together. */
export class DeliveryRepository {
  private readonly file: string;
  private readonly lock: FileLock;
  private readonly token = randomUUID();
  private data: { schema: 1; sequence: number; orders: DeliveryOrder[] };
  private leased = false;
  private closed = false;
  private heartbeat: ReturnType<typeof setInterval> | undefined;

  public constructor(public readonly directory: string, private readonly onCompromise: () => void = () => {}) {
    mkdirSync(directory, { recursive: true });
    this.file = join(directory, 'orders.json');
    this.lock = new FileLock(this.file, { leaseMs: 30000, waitMs: 0 });
    this.data = existsSync(this.file) ? this.read() : { schema: 1, sequence: 0, orders: [] };
  }

  public list(): DeliveryOrder[] { this.data = existsSync(this.file) ? this.read() : this.data; return structuredClone(this.data.orders); }
  public sequence(): number { return this.data.sequence; }
  public get(id: string): DeliveryOrder {
    const order = this.list().find((item) => item.id === id);
    if (order === undefined) throw new Error(AppText.t('交付单不存在'));
    return order;
  }

  public change(id: string, change: (order: DeliveryOrder) => void): DeliveryOrder {
    this.acquire();
    this.data = existsSync(this.file) ? this.read() : this.data;
    const next = structuredClone(this.data);
    const order = next.orders.find((item) => item.id === id);
    if (order === undefined) throw new Error(AppText.t('交付单不存在'));
    change(order);
    order.version++;
    order.updatedAt = new Date().toISOString();
    next.sequence++;
    this.commit(next);
    return structuredClone(order);
  }

  public add(order: DeliveryOrder): DeliveryOrder {
    this.acquire();
    this.data = existsSync(this.file) ? this.read() : this.data;
    const duplicate = this.data.orders.find((item) => item.requestId === order.requestId);
    if (duplicate !== undefined) return structuredClone(duplicate);
    if (this.data.orders.some((item) => item.id === order.id)) throw new Error(AppText.t('重复交付单'));
    this.commit({ ...this.data, sequence: this.data.sequence + 1, orders: [...this.data.orders, structuredClone(order)] });
    return structuredClone(order);
  }

  public recover(): void {
    this.acquire();
    for (const order of this.list()) {
      if (order.status !== 'running' && order.status !== 'paused') continue;
      this.change(order.id, (record) => {
        record.status = 'needs_attention';
        if (record.candidate !== undefined && (record.candidate.status === 'running' || (record.candidate.status === undefined && record.candidate.commit === ''))) { record.candidate.status = 'interrupted'; delete record.candidate.observedHead; record.candidate.endedAt = new Date().toISOString(); record.candidate.error = AppText.t('集成执行已中断，请核对候选工作区后重新集成'); }
        for (const task of record.tasks) {
          if (!['running', 'queued'].includes(task.status)) continue;
          task.status = 'interrupted';
          task.reason = AppText.t('执行进程已结束，继续将创建新的执行记录');
          const attempt = task.attempts.at(-1);
          if (attempt?.status === 'running') { attempt.status = 'interrupted'; attempt.endedAt = new Date().toISOString(); }
        }
      });
    }
  }

  public close(): void {
    this.closed = true;
    if (!this.leased) return;
    clearInterval(this.heartbeat);
    this.lock.release();
    this.leased = false;
  }

  private read(): { schema: 1; sequence: number; orders: DeliveryOrder[] } {
    return DeliveryStoredState.parse(JSON.parse(readFileSync(this.file, 'utf8')) as unknown);
  }

  private acquire(): void {
    if (this.closed) throw new Error(AppText.t('任务中心正在关闭'));
    if (this.leased) { this.lock.assertHeld(); return; }
    if (!this.lock.tryAcquire()) throw new Error(AppText.t('该项目的任务中心已由另一进程管理'));
    this.leased = true;
    this.heartbeat = setInterval(() => {
      let held = false;
      try { held = this.lock.renew(); } catch { held = false; }
      if (!held) { clearInterval(this.heartbeat); this.onCompromise(); }
    }, 5000);
    this.heartbeat.unref();
    this.data = existsSync(this.file) ? this.read() : this.data;
  }

  private commit(next: { schema: 1; sequence: number; orders: DeliveryOrder[] }): void {
    this.lock.assertHeld();
    const temp = this.file + '.' + this.token + '.tmp';
    writeFileSync(temp, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 });
    renameSync(temp, this.file);
    this.data = next;
  }
}
