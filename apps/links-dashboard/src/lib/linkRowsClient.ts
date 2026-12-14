import type { AuthFetch } from "@/components/auth/AuthProvider";

const PAGE_SIZE = 100;

export class LinkRowsRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "LinkRowsRequestError";
    this.status = status;
  }
}

export async function fetchAllLinkRows<T>(authFetch: AuthFetch, baseQuery = ""): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (offset < total) {
    const separator = baseQuery ? "&" : "";
    const res = await authFetch(`/api/v1/links?${baseQuery}${separator}limit=${PAGE_SIZE}&offset=${offset}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new LinkRowsRequestError(json.error || `Unable to load links (${res.status})`, res.status);
    }
    const pageRows = Array.isArray(json.data) ? json.data : [];
    rows.push(...pageRows);
    total = Number(json.pagination?.total ?? rows.length);
    if (pageRows.length === 0) break;
    offset += pageRows.length;
  }

  return rows;
}
