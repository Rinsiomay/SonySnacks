import { createProductOption, deleteProductOption, renameProductOption } from "@/lib/product-writes";
import { refreshInventory } from "@/lib/refresh-inventory";
import type { ProductOptionKind } from "@/lib/products";

type OptionCommand = { kind: ProductOptionKind } & (
  | { action: "add"; name: string }
  | { action: "rename"; original: string; name: string }
  | { action: "delete"; original: string }
);

export async function updateProductOption(command: OptionCommand) {
  if (command.kind !== "category" && command.kind !== "unit") return { code: "VALIDATION_ERROR" as const };

  const { kind } = command;
  let result;
  switch (command.action) {
    case "add": result = await createProductOption(kind, command.name); break;
    case "rename": result = await renameProductOption(kind, command.original, command.name); break;
    case "delete": result = await deleteProductOption(kind, command.original); break;
    default: return { code: "VALIDATION_ERROR" as const };
  }

  await refreshInventory().catch(() => undefined);
  return result;
}
