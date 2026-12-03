export interface DeliveryEvidence {
  readonly id: string;
  readonly name: string;
  readonly attemptId: string;
  readonly revision: string;
  readonly command: string;
  readonly cwd: string;
  readonly node: string;
  readonly executable: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly exitCode: number | null;
  readonly status: 'passed' | 'failed' | 'canceled' | 'stale';
  readonly output: string;
  readonly outputTruncated: boolean;
}
