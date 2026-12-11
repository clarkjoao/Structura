import type { Folder } from "@/features/diagram";
import { FOLDER_ROOT } from "./ids";

export function buildFolders(): Record<string, Folder> {
  return {
    [FOLDER_ROOT]: { id: FOLDER_ROOT, name: "ShopFlow", parentId: null, domain: "seed" },
  };
}
