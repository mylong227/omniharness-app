/** getRandomValues also works in authenticated remote HTTP workbenches. */
export class DeliveryId {
  private constructor() {}
  public static create(): string { return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''); }
}
