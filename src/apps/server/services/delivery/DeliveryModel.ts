import type { ModelPort, ModelRequest, ModelOutput, ToolInputDelta } from '../../../../host/kernel/contracts.ts';

/** Cancellation remains effective even when it arrives before Agent registration. */
export class DeliveryModel implements ModelPort {
  public readonly name: string;
  public readonly stream?: NonNullable<ModelPort['stream']>;
  public constructor(private readonly inner: ModelPort, private readonly signal: AbortSignal) {
    this.name = inner.name;
    if (inner.stream !== undefined) {
      this.stream = async (request, callbacks) => {
        const result = await inner.stream!(this.request(request), { ...callbacks, ...(callbacks.onReset === undefined ? {} : { onReset: (attempt: number) => { if (!this.signal.aborted) callbacks.onReset?.(attempt); } }), onText: (text) => { if (!this.signal.aborted) callbacks.onText(text); }, ...(callbacks.onToolInput === undefined ? {} : { onToolInput: (delta: ToolInputDelta) => { if (!this.signal.aborted) callbacks.onToolInput?.(delta); } }) });
        this.signal.throwIfAborted();
        return result;
      };
    }
  }
  public async generate(request: ModelRequest): Promise<ModelOutput> {
    const result = await this.inner.generate(this.request(request));
    this.signal.throwIfAborted();
    return result;
  }
  private request(request: ModelRequest): ModelRequest {
    this.signal.throwIfAborted();
    return { ...request, signal: request.signal === undefined ? this.signal : AbortSignal.any([this.signal, request.signal]) };
  }
}
