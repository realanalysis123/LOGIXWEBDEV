const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

export function apiMediaUrl(path: string): string {
  const apiOrigin = new URL(API_BASE_URL, window.location.origin).origin;
  return new URL(path, apiOrigin).toString();
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function sendRequest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...init.headers,
    },
  });
}

function formatErrorDetail(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map(formatErrorDetail).filter(Boolean).join("; ");
  }
  if (typeof detail === "object" && detail !== null) {
    const record = detail as Record<string, unknown>;
    const message = record.message ?? record.msg ?? record.error ?? record.detail;
    if (message !== undefined) {
      const formatted = formatErrorDetail(message);
      const location = Array.isArray(record.loc)
        ? record.loc.filter((part) => typeof part === "string" || typeof part === "number").join(".")
        : "";
      return location ? `${location}: ${formatted}` : formatted;
    }
    return JSON.stringify(detail);
  }
  return detail === undefined || detail === null ? "" : String(detail);
}

async function responseError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const rawDetail =
    typeof body === "object" && body !== null && "detail" in body
      ? body.detail
      : null;
  const detail = formatErrorDetail(rawDetail) || `Request failed (${response.status})`;
  return new ApiError(detail, response.status);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await sendRequest(path, init);
  if (!response.ok) throw await responseError(response);
  return response.json() as Promise<T>;
}

export async function apiBlob(
  path: string,
  init: RequestInit = {},
): Promise<Blob> {
  const response = await sendRequest(path, init);
  if (!response.ok) throw await responseError(response);
  return response.blob();
}
