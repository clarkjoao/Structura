import type { Diagram, Folder } from "../../features/diagram/model/diagram.types";
import type { ServiceDefinition } from "../../features/diagram/model/service.types";
import { SEED_SF_DIAGRAMS, SEED_SF_FOLDERS } from "./shopflow";

export const SEED_SERVICES: Record<string, ServiceDefinition> = {};

export const SEED_DIAGRAMS: Record<string, Diagram> = {
  ...SEED_SF_DIAGRAMS,
};

export const SEED_FOLDERS: Record<string, Folder> = {
  ...SEED_SF_FOLDERS,
};
