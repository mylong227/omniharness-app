import { AppText } from '../../../i18n/AppText.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { DeliveryCheck } from '../../../../types/delivery/DeliveryCheck.ts';
import type { DeliveryEvidence } from '../../../../types/delivery/DeliveryEvidence.ts';
import { DeliveryGit } from './DeliveryGit.ts';
import { DeliveryCapacity } from './DeliveryCapacity.ts';
import { DeliveryProcess } from './DeliveryProcess.ts';

/** Check evidence is usable only for the exact source snapshot it verified. */
export class VerificationService {
  public constructor(private readonly git: DeliveryGit, private readonly capacity: DeliveryCapacity, private readonly processRunner = new DeliveryProcess()) {}

  public async run(workspace: string, checks: readonly DeliveryCheck[], attemptId: string, temp: string, signal: AbortSignal, save: (evidence: DeliveryEvidence) => void): Promise<string> {
    return this.capacity.use(signal, async () => {
      const revision = await this.git.revision(workspace, signal);
      for (const check of checks) {
        signal.throwIfAborted();
        const startedAt = new Date().toISOString();
        const result = await this.processRunner.run(check.command, workspace, join(temp, attemptId), check.timeoutMs, signal);
        const fresh = await this.git.revision(workspace) === revision;
        const status = result.canceled ? 'canceled' : !fresh ? 'stale' : result.exitCode === 0 ? 'passed' : 'failed';
        const id = randomUUID();
        const logs = join(dirname(temp), 'evidence'); mkdirSync(logs, { recursive: true });
        writeFileSync(join(logs, id + '.log'), result.output, { encoding: 'utf8', mode: 0o600 });
        save({ id, name: check.name, attemptId, revision, command: check.command, cwd: workspace, node: process.version, executable: process.execPath, startedAt, endedAt: new Date().toISOString(), exitCode: result.exitCode, status, output: result.output.slice(0, 16000), outputTruncated: result.output.length > 16000 });
        if (status !== 'passed') throw new Error(AppText.t('验证未通过：') + check.name + '（' + status + '）');
      }
      return revision;
    });
  }
}
