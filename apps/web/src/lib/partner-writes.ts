import { readApiProblem } from "./api-problem";
import { partnerPath, priceReferencesPath } from "./partner-paths";
import type { Partner, PartnerInput, PartnerProblem, PriceBatch, PriceReference } from "./partner-types";

const unconfirmed: PartnerProblem = {
  type: "about:blank",
  title: "Simpanan belum terkonfirmasi",
  status: 503,
  code: "REQUEST_FAILED",
  detail: "Perubahan belum dapat dikonfirmasi. Periksa data sebelum mencoba lagi.",
};

async function request<T>(path: string, method: "GET" | "POST" | "PATCH", payload?: object): Promise<T | PartnerProblem> {
  try {
    const response = await fetch(`/api/v1${path}`, {
      method,
      cache: "no-store",
      credentials: "same-origin",
      headers: payload && { "Content-Type": "application/json" },
      body: payload && JSON.stringify(payload),
    });
    if (response.ok) return await response.json();

    const problem = await readApiProblem(response);
    if (response.status === 401 && problem?.code === "AUTH_REQUIRED") window.location.assign("/login");
    if (!problem || response.status >= 500) return unconfirmed;
    return {
      type: problem.type ?? "about:blank",
      title: problem.title ?? unconfirmed.title,
      status: response.status,
      detail: problem.detail ?? unconfirmed.detail,
      code: problem.code,
      errors: problem.errors,
    };
  } catch {
    return unconfirmed;
  }
}

export function createPartner(input: PartnerInput) {
  return request<Partner>("/partners", "POST", input);
}

export function updatePartner(id: string, input: Partial<PartnerInput>) {
  const path = partnerPath(id);
  if (Object.values(input).every(value => value === undefined)) return request<Partner>(path, "GET");
  return request<Partner>(path, "PATCH", input);
}

export function savePriceReferences(id: string, batch: PriceBatch) {
  return request<{ items: PriceReference[] }>(priceReferencesPath(id), "PATCH", batch);
}
