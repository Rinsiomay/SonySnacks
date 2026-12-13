import "server-only";

import { createHash } from "node:crypto";

import { getSessionToken } from "./private-api";

export async function pageDataKey(page: string, filters?: unknown) {
  const token = await getSessionToken();
  const sessionKey = createHash("sha256").update("sony-snack-page-data:").update(token ?? "").digest("base64url");
  return JSON.stringify([sessionKey, page, filters]);
}
