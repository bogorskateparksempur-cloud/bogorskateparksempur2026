export class IncompleteReadError extends Error {
  retryable: boolean;
  constructor(message: string, options?: { retryable?: boolean });
}
export type PageResult<T> = { data: T[] | null; error: unknown; count: number | null };
export function fetchAllRows<T = Record<string, unknown>>(
  buildQuery: () => { range(from: number, to: number): PromiseLike<PageResult<T>> },
  options?: { pageSize?: number; label?: string; attempts?: number; maxPages?: number; keyOf?: ((row: T) => unknown) | null },
): Promise<T[]>;
