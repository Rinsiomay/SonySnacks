import { readApiProblem } from "./api-problem";
import type { SaleDraft, SalePreview, SaleProblem } from "./sales";
import type { SaleDetail } from "./transactions";

async function postSale<T>(path: string, draft: SaleDraft, key?: string): Promise<T | SaleProblem> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key !== undefined) headers["Idempotency-Key"] = key;

  const response = await fetch(`/api/v1${path}`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers,
    body: JSON.stringify(draft),
  });
  if (response.ok) return response.json();

  const problem = await readApiProblem(response);
  if (response.status === 401 && problem?.code === "AUTH_REQUIRED") window.location.assign("/login");
  if (!problem?.type || !problem.title || !problem.detail || response.status >= 500) {
    throw new Error(`Sale request failed (${response.status}).`);
  }
  return { ...problem, type: problem.type, title: problem.title, detail: problem.detail, status: response.status };
}

export function previewSale(draft: SaleDraft) {
  return postSale<SalePreview>("/sales/calculate-preview", draft);
}

export function saveSale(draft: SaleDraft & { preview_token: string }, key: string) {
  return postSale<SaleDetail>("/sales", draft, key);
}
