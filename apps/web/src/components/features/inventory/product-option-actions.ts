"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createProductOption, deleteProductOption, renameProductOption, type ProductOptionKind } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

type OptionCommand = { kind: ProductOptionKind } & (
  | { action: "add"; name: string }
  | { action: "rename"; original: string; name: string }
  | { action: "delete"; original: string }
);

export async function updateProductOption(command: OptionCommand) {
  if (!await getCurrentSession()) redirect("/login");
  if (command.kind !== "category" && command.kind !== "unit") return { code: "VALIDATION_ERROR" as const };

  const { kind } = command;
  let result;
  switch (command.action) {
    case "add": result = createProductOption(kind, command.name); break;
    case "rename": result = renameProductOption(kind, command.original, command.name); break;
    case "delete": result = deleteProductOption(kind, command.original); break;
    default: return { code: "VALIDATION_ERROR" as const };
  }

  revalidatePath("/dashboard/produk", "layout");
  return result;
}
