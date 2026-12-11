interface ApiProblem {
  code: string;
  errors?: { path: string; message: string }[];
}

export async function readApiProblem(response: Response): Promise<ApiProblem | null> {
  if (!response.headers.get("content-type")?.startsWith("application/problem+json")) return null;

  const problem = await response.json().catch(() => null);
  return problem && typeof problem.code === "string" ? problem : null;
}

export async function isAuthRequired(response: Response) {
  return response.status === 401 && (await readApiProblem(response))?.code === "AUTH_REQUIRED";
}
