/**
 * Minimal Cloudflare Durable Object types for the repository-level typecheck.
 * The Worker package uses @cloudflare/workers-types for complete runtime types.
 */

declare interface DurableObjectId {
  equals?(other: DurableObjectId): boolean;
  readonly name?: string;
}

declare interface DurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

declare interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}

declare interface DurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

declare interface DurableObjectState {
  readonly storage: DurableObjectStorage;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}
