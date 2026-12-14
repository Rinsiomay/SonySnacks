interface ApiProblem {
  code: string;
  type?: string;
  title?: string;
  detail?: string;
  errors?: { path: string; message: string; current_stock?: number; max_discount?: string }[];
}

export async function readApiProblem(response: Response): Promise<ApiProblem | null> {
  if (!response.headers.get("content-type")?.startsWith("application/problem+json")) return null;

  const problem = await response.json().catch(() => null);
  return problem && typeof problem.code === "string" ? problem : null;
}

export async function isAuthRequired(response: Response) {
  return response.status === 401 && (await readApiProblem(response))?.code === "AUTH_REQUIRED";
}
