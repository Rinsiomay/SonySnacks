export interface Partner {
  id: string;
  code: string;
  name: string;
  type: "toko" | "sales";
  contact: string | null;
  terms_note: string | null;
  active: boolean;
  updated_at: string;
}

export interface Pagination {
  page?: number;
  page_size?: number;
}

export interface PartnerQuery extends Pagination {
  q?: string;
  type?: Partner["type"];
}

export interface PartnerList {
  data: Partner[];
  page: number;
  page_size: number;
  total: number;
}

export interface PriceReference {
  product_id: string;
  name: string;
  unit: string;
  sale_price: string;
  updated_at: string;
}

export type PartnerInput = Pick<Partner, "name" | "type"> & Partial<Pick<Partner, "contact" | "terms_note">>;
export type PriceBatch = { items: Pick<PriceReference, "product_id" | "sale_price">[] };
export type PartnerDemo = "empty" | undefined;

export interface PriceReferencePage extends Omit<PartnerList, "data"> {
  data: PriceReference[];
}

export interface PartnerProblem {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  errors?: { path: string; message: string }[];
}
