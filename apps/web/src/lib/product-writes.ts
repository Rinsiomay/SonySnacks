import { readApiProblem } from "./api-problem";
import { optionPath, productPath } from "./product-paths";
import type {
  CreatedProduct, CreateProductInput, PageResult, Product, ProductOption, ProductOptionKind,
  StockAdjustmentDetail, StockAdjustmentInput, StockReceiptDetail, StockReceiptError,
  StockReceiptInput, UpdateProductInput,
} from "./product-types";

type Problem = NonNullable<Awaited<ReturnType<typeof readApiProblem>>>;

async function request<T>(path: string, init?: RequestInit): Promise<{ data: T } | { problem: Problem; status: number }> {
  const response = await fetch(`/api/v1${path}`, { ...init, cache: "no-store", credentials: "same-origin" });
  if (response.ok) {
    const data: T = response.status === 204 ? undefined : await response.json();
    return { data } as const;
  }

  const problem = await readApiProblem(response);
  if (response.status === 401 && problem?.code === "AUTH_REQUIRED") {
    window.location.assign("/login");
  }
  if (!problem || response.status >= 500 || response.status === 401 || response.status === 403
    || problem.code === "IDEMPOTENCY_IN_PROGRESS") {
    throw new Error(`Inventory request failed (${response.status}).`);
  }
  return { problem, status: response.status } as const;
}

function json(method: "POST" | "PATCH", payload: object, key?: string): RequestInit {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key) headers.set("Idempotency-Key", key);
  return { method, headers, body: JSON.stringify(payload) };
}

function validationField(problem: Problem) {
  return problem.errors?.[0]?.path.slice(1);
}

function writeError(problem: Problem) {
  if (problem.code === "DUPLICATE_NAME" || problem.code === "NOT_FOUND" || problem.code === "OPTION_IN_USE"
    || problem.code === "IDEMPOTENCY_KEY_REUSED" || problem.code === "NO_CHANGES") {
    return { code: problem.code } as const;
  }
  return { code: "VALIDATION_ERROR", field: validationField(problem) } as const;
}

export async function getCategoryNames(): Promise<string[]> {
  const names: string[] = [];
  let lastPage = 1;
  for (let page = 1; page <= lastPage; page += 1) {
    const response = await request<PageResult<ProductOption>>(`${optionPath("category")}?page=${page}&page_size=100`);
    if ("problem" in response) throw new Error("Product categories could not be read.");
    const result = response.data;
    lastPage = Math.ceil(result.total / result.page_size);
    names.push(...result.data.map(option => option.name));
  }
  return names;
}

export async function createProduct(input: CreateProductInput, key: string) {
  const result = await request<CreatedProduct>("/products", json("POST", input, key));
  return "problem" in result ? writeError(result.problem) : result.data;
}

export async function updateProduct(id: string, input: UpdateProductInput) {
  const method = Object.keys(input).length ? json("PATCH", input) : undefined;
  const result = await request<Product>(productPath(id), method);
  return "problem" in result ? writeError(result.problem) : { product: result.data };
}

export async function setProductArchived(id: string, archived: boolean) {
  const result = await request<Product>(`${productPath(id)}/${archived ? "archive" : "restore"}`, { method: "POST" });
  return "problem" in result ? writeError(result.problem) : { product: result.data };
}

export async function uploadPhoto(form: FormData) {
  const result = await request<{ upload_id: string; expires_at: string }>("/products/photo-uploads", {
    method: "POST",
    body: form,
  });
  if ("problem" in result) {
    return { error: result.problem.errors?.find(error => error.path === "/file")?.message
      ?? result.problem.detail ?? "Foto belum bisa diunggah. Coba lagi." };
  }
  return result.data;
}

export async function createProductOption(kind: ProductOptionKind, name: string) {
  const result = await request<{ name: string }>(optionPath(kind), json("POST", { name }));
  return "problem" in result ? writeError(result.problem) : result.data;
}

export async function renameProductOption(kind: ProductOptionKind, original: string, name: string) {
  const result = await request<{ name: string }>(optionPath(kind, original), json("PATCH", { name }));
  return "problem" in result ? writeError(result.problem) : result.data;
}

export async function deleteProductOption(kind: ProductOptionKind, name: string) {
  const result = await request<undefined>(optionPath(kind, name), { method: "DELETE" });
  return "problem" in result ? writeError(result.problem) : undefined;
}

const receiptFormatMessages = {
  product_id: "Pilih produk lain.",
  quantity: "Masukkan bilangan bulat lebih dari 0 sesuai batas jumlah.",
  transaction_date: "Pilih tanggal yang valid hingga hari ini.",
};

// Validator skema API membalas dalam bahasa Inggris, jadi pesannya diganti. Pesan aturan bisnis diteruskan apa adanya.
function receiptErrors(problem: Problem): StockReceiptError[] {
  const schemaError = problem.detail === "Body permintaan tidak valid.";
  return (problem.errors ?? []).flatMap(({ path, message }): StockReceiptError[] => {
    if (path === "/transaction_date") {
      return [{ field: "transaction_date", message: schemaError ? receiptFormatMessages.transaction_date : message }];
    }
    const match = /^\/items\/(\d+)\/(product_id|quantity)$/.exec(path);
    if (!match) return [];
    const field = match[2] as "product_id" | "quantity";
    return [{ item: Number(match[1]), field, message: schemaError ? receiptFormatMessages[field] : message }];
  });
}

export async function saveStockReceipt(input: StockReceiptInput, key: string) {
  const result = await request<StockReceiptDetail>("/stock-in", json("POST", input, key));
  if (!("problem" in result)) return result.data;
  if (result.problem.code === "IDEMPOTENCY_KEY_REUSED") return { code: "IDEMPOTENCY_KEY_REUSED" } as const;
  return { code: "VALIDATION_ERROR", errors: receiptErrors(result.problem) } as const;
}

export async function saveStockAdjustment(id: string, input: StockAdjustmentInput, key: string) {
  const result = await request<StockAdjustmentDetail>(`${productPath(id)}/stock-adjustments`, json("POST", input, key));
  if (!("problem" in result)) return result.data;
  if (result.status === 409 && result.problem.code === "PREVIEW_CHANGED") {
    const stock = result.problem.errors?.find(error => error.path === "/expected_stock_before")?.current_stock;
    if (typeof stock === "number" && Number.isSafeInteger(stock) && stock >= 0) {
      return { code: "PREVIEW_CHANGED", stock } as const;
    }
    throw new Error("Current stock is missing from the stock adjustment conflict.");
  }
  return writeError(result.problem);
}
