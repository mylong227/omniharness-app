import { AppText } from '../../../i18n/AppText.ts';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SecretRedactor } from '../../../../host/kernel/util.ts';
import { StringDecoder } from 'node:string_decoder';
import type { DeliveryProcessResult } from '../../../../types/delivery/DeliveryProcessResult.ts';

/** Executes explicitly configured checks and owns their process trees. */
export class DeliveryProcess {
  public async run(command: string, cwd: string, temp: string, timeoutMs: number, signal: AbortSignal, variables: Readonly<Record<string, string>> = {}): Promise<DeliveryProcessResult> {
    signal.throwIfAborted();
    mkdirSync(temp, { recursive: true });
    return new Promise((resolve) => {
      const windows = process.platform === 'win32';
      const child = spawn(windows ? join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '/bin/sh',
        windows ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./WindowsTaskRunner.ps1', import.meta.url)), '-CommandBase64', Buffer.from(command, 'utf8').toString('base64')] : ['-c', command], {
          cwd, windowsHide: true, detached: !windows,
          env: { ...process.env, ...variables, PATH: dirname(process.execPath) + delimiter + (process.env['PATH'] ?? ''), TEMP: temp, TMP: temp, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
        });
      let output = '';
      let outputBytes = 0;
      let outputLimited = false;
      const stdoutDecoder = new StringDecoder('utf8'); const stderrDecoder = new StringDecoder('utf8');
      let settled = false;
      let canceled = false;
      let reason: DeliveryProcessResult['reason'] = 'completed';
      const stop = (): void => {
        clearTimeout(timer);
        if (child.pid === undefined) return;
        if (windows) {
          const killer = spawn(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          killer.on('error', () => { child.kill(); });
        } else {
          try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
        }
      };
      const abort = (): void => { canceled = true; if (reason === 'completed') reason = 'canceled'; stop(); };
      const timer = setTimeout(() => { output += AppText.t('\n命令超时，已终止进程树'); canceled = true; reason = 'timed_out'; stop(); }, timeoutMs);
      const finish = (exitCode: number | null): void => {
        if (settled) return;
        settled = true;
        output += stdoutDecoder.end() + stderrDecoder.end();
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        resolve({ exitCode, canceled: canceled || signal.aborted, reason: reason === 'completed' && signal.aborted ? 'canceled' : reason, output: SecretRedactor.redactText(output) });
      };
      const consume = (chunk: Buffer, decoder: StringDecoder): void => {
        if (settled || outputLimited) return;
        const remaining = Math.max(0, 2_000_000 - outputBytes); outputBytes += chunk.length;
        output += decoder.write(chunk.subarray(0, remaining));
        if (outputBytes > 2_000_000) { outputLimited = true; output += AppText.t('\n输出超过 2MB，已终止'); canceled = true; reason = 'output_limit'; stop(); }
      };
      child.stdout.on('data', (chunk: Buffer) => consume(chunk, stdoutDecoder));
      child.stderr.on('data', (chunk: Buffer) => consume(chunk, stderrDecoder));
      child.on('error', (error) => { reason = 'spawn_failed'; output += '\n' + error.message; finish(null); });
      child.on('close', finish);
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    });
  }
}
