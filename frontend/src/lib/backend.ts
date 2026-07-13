"use client";

export type UploadedDocument = {
  id: string;
  scope: "KYC" | "ASSET";
  category: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  downloadPath: string;
};

export function getBackendUrl() {
  const raw = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";
  return raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

const SESSION_HINT_KEY = "rwa_session_hint";

export function storeTokens(tokens: { accessToken: string; refreshToken: string }) {
  void tokens;
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SESSION_HINT_KEY, "1");
  window.dispatchEvent(new Event("rwa-auth-changed"));
}

export function getAccessToken() {
  if (typeof window === "undefined") return null;
  return null;
}

export function hasSessionHint() {
  return typeof window !== "undefined" && window.localStorage.getItem(SESSION_HINT_KEY) === "1";
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_HINT_KEY);
  window.dispatchEvent(new Event("rwa-auth-changed"));
}

let refreshRequest: Promise<boolean> | null = null;

function refreshSession() {
  if (refreshRequest) return refreshRequest;

  refreshRequest = fetch(getBackendUrl() + "/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    credentials: "include",
  })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshRequest = null;
    });

  return refreshRequest;
}

async function parseError(response: Response) {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text);
    return parsed.message ? (Array.isArray(parsed.message) ? parsed.message.join(", ") : parsed.message) : text;
  } catch {
    return text;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
  const url = getBackendUrl() + path;
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");

  const response = await fetch(url, { ...options, headers, credentials: "include" });
  if (response.status === 401 && !retried && !["/auth/login", "/auth/register", "/auth/refresh"].includes(path)) {
    if (await refreshSession()) return apiFetch<T>(path, options, true);
    clearTokens();
  }
  if (!response.ok) {
    const message = await parseError(response);
    throw new Error(message || "Request failed (" + response.status + ")");
  }

  return (await response.json()) as T;
}

export async function uploadDocument(file: File, scope: "KYC" | "ASSET", category: string) {
  const form = new FormData();
  form.set("file", file);
  form.set("scope", scope);
  form.set("category", category);
  return apiFetch<UploadedDocument>("/documents", { method: "POST", body: form });
}

export async function downloadDocument(document: Pick<UploadedDocument, "id" | "originalName">) {
  const headers = new Headers();
  const response = await fetch(getBackendUrl() + "/documents/" + document.id, {
    headers,
    credentials: "include",
  });
  if (!response.ok) throw new Error(await parseError(response));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = document.originalName;
  anchor.click();
  URL.revokeObjectURL(url);
}
