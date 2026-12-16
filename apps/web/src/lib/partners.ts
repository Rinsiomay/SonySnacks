import "server-only";

import { redirect } from "next/navigation";

import { readApiProblem } from "./api-problem";
import { partnerPath, priceReferencesPath } from "./partner-paths";
import { fetchPrivateApi, getSessionToken } from "./private-api";
import { uuidPattern } from "./product-paths";
import type { Pagination, Partner, PartnerList, PartnerProblem, PartnerQuery, PriceReference, PriceReferencePage } from "./partner-types";

export type { Partner, PartnerDemo, PartnerInput, PartnerList, PartnerQuery, PriceBatch, PriceReference } from "./partner-types";

function paginationParams({ page, page_size }: Pagination) {
  const params = new URLSearchParams();
  if (page && Number.isSafeInteger(page) && page > 0) params.set("page", String(page));
  if (page_size && Number.isSafeInteger(page_size) && page_size > 0) params.set("page_size", String(Math.min(page_size, 100)));
  return params;
}

function partnerNotFound(): PartnerProblem {
  return {
    type: "about:blank", title: "Not Found", status: 404, code: "NOT_FOUND",
    detail: "Mitra tidak ditemukan.",
  };
}

async function readPartnerResource<T>(path: string): Promise<T | PartnerProblem> {
  const token = await getSessionToken();
  if (!token) redirect("/login");

  const response = await fetchPrivateApi(path, token);
  if (response.ok) return response.json();

  const problem = await readApiProblem(response);
  if (response.status === 401 && problem?.code === "AUTH_REQUIRED") redirect("/login");
  if (response.status === 404 && problem?.code === "NOT_FOUND") return partnerNotFound();
  throw new Error(`Partner request failed (${response.status}).`);
}

export async function getPartners(query: PartnerQuery = {}): Promise<PartnerList> {
  const q = query.q?.trim();
  const params = paginationParams(query);
  if (query.type) params.set("type", query.type);
  if (q && q.length <= 150) params.set("q", q);

  const list = await readPartnerResource<PartnerList>(`/partners?${params}`);
  if ("status" in list) throw new Error("Partner list could not be read.");
  // No partner name can match a search longer than the API's name limit.
  if (q && q.length > 150) return { ...list, data: [], page: 1, total: 0 };
  return list;
}

export async function getPartner(id: string): Promise<Partner | PartnerProblem> {
  if (!uuidPattern.test(id)) return partnerNotFound();
  return readPartnerResource(partnerPath(id));
}

export async function getPriceReferences(id: string, query: Pagination & { product_id?: string } = {}): Promise<PriceReferencePage | PartnerProblem> {
  if (!uuidPattern.test(id)) return partnerNotFound();
  const params = paginationParams(query);
  if (query.product_id) params.set("product_id", query.product_id);
  return readPartnerResource(`${priceReferencesPath(id)}?${params}`);
}

export async function getAllPriceReferences(id: string): Promise<PriceReference[] | PartnerProblem> {
  const first = await getPriceReferences(id, { page_size: 100 });
  if ("status" in first) return first;

  const lastPage = Math.ceil(first.total / first.page_size);
  const rest = await Promise.all(Array.from({ length: Math.max(0, lastPage - 1) }, (_, index) =>
    getPriceReferences(id, { page: index + 2, page_size: first.page_size })));
  const problem = rest.find(next => "status" in next);
  if (problem && "status" in problem) return problem;
  return [first, ...rest].flatMap(next => "status" in next ? [] : next.data);
}
