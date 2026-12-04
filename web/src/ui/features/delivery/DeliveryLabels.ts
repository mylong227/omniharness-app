/** User-facing state labels shared by delivery panels. */
export class DeliveryLabels {
  private constructor() {}
  public static of(value: string): string {
    const labels: Record<string, string> = { draft: '待确认', running: '执行中', paused: '已暂停调度', needs_attention: '待处理', awaiting_acceptance: '待验收', accepted: '已验收', archived: '已归档', pending: '待调度', queued: '等待资源', ready: '可集成', integrated: '已集成', failed: '失败', canceled: '已取消', interrupted: '待恢复', blocked: '等待上游', preparing: '准备中', implementing: '实现中', verifying: '验证中', reviewing: '评审中', finished: '已完成', passed: '通过', stale: '已过期', timed_out: '已超时', skipped: '已跳过', not_run: '未执行', completed: '已完成', output_limit: '失败', spawn_failed: '失败', not_recorded: '未记录' };
    return labels[value] ?? value;
  }
}
