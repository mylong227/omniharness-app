import type { ToolPort, ToolCall, ToolContext, ToolDefinition, ToolResult } from '../../../../host/kernel/contracts.ts';

/** Adds only this attempt's host-owned environment to the existing tool owner. */
export class DeliveryToolEnvironment implements ToolPort {
  public readonly name: string;
  public constructor(private readonly inner: ToolPort, private readonly variables: Readonly<Record<string, string>>) { this.name = inner.name; }
  public list(): readonly ToolDefinition[] { return this.inner.list(); }
  public listDirect(): readonly ToolDefinition[] { return this.inner.listDirect?.() ?? this.inner.list(); }
  public unregister(name: string): boolean { return this.inner.unregister?.(name) ?? false; }
  public lastFailure(sessionId: string): string | undefined { return this.inner.lastFailure?.(sessionId); }
  public execute(call: ToolCall, context: ToolContext): Promise<ToolResult> { return this.inner.execute(call, { ...context, environment: { ...context.environment, ...this.variables } }); }
}
