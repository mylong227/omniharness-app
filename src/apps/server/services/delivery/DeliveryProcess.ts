import { AppText } from '../../../i18n/AppText.ts';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SecretRedactor } from '../../../../host/kernel/util.ts';

/** Executes explicitly configured checks and owns their process trees. */
export class DeliveryProcess {
  public async run(command: string, cwd: string, temp: string, timeoutMs: number, signal: AbortSignal): Promise<{ exitCode: number | null; canceled: boolean; output: string }> {
    signal.throwIfAborted();
    mkdirSync(temp, { recursive: true });
    return new Promise((resolve) => {
      const windows = process.platform === 'win32';
      const child = spawn(windows ? join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '/bin/sh',
        windows ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./WindowsTaskRunner.ps1', import.meta.url)), '-CommandBase64', Buffer.from(command, 'utf8').toString('base64')] : ['-c', command], {
          cwd, windowsHide: true, detached: !windows,
          env: { ...process.env, PATH: dirname(process.execPath) + delimiter + (process.env['PATH'] ?? ''), TEMP: temp, TMP: temp, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
        });
      let output = '';
      let settled = false;
      let canceled = false;
      const stop = (): void => {
        if (child.pid === undefined) return;
        if (windows) {
          const killer = spawn(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          killer.on('error', () => { child.kill(); });
        } else {
          try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
        }
      };
      const abort = (): void => { canceled = true; stop(); };
      const timer = setTimeout(() => { output += AppText.t('\n命令超时，已终止进程树'); canceled = true; stop(); }, timeoutMs);
      const finish = (exitCode: number | null): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        resolve({ exitCode, canceled: canceled || signal.aborted, output: SecretRedactor.redactText(output) });
      };
      const consume = (chunk: Buffer): void => {
        if (output.length < 2_000_000) output += chunk.toString('utf8');
        else { output += AppText.t('\n输出超过 2MB，已终止'); canceled = true; stop(); }
      };
      child.stdout.on('data', consume);
      child.stderr.on('data', consume);
      child.on('error', (error) => { output += '\n' + error.message; finish(null); });
      child.on('close', finish);
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    });
  }
}
