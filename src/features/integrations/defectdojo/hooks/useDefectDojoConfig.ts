import {
  readSecretItem,
  removeSecretItem,
  writeSecretItem,
} from "@/infrastructure/persistence/kvStorage";
import { useState, useCallback } from "react";
import type { DefectDojoConfig } from "../types";

const STORAGE_KEY = "defectdojo:config";
const ADAPTER_KEY = `structura_${STORAGE_KEY}`;

const LEGACY_KEY = "structura:defectdojo:config";

export function useDefectDojoConfig() {
  const [config, setConfig] = useState<DefectDojoConfig | null>(() => {
    try {
      const raw = readSecretItem(ADAPTER_KEY) ?? readSecretItem(LEGACY_KEY);
      return raw ? (JSON.parse(raw) as DefectDojoConfig) : null;
    } catch {
      return null;
    }
  });

  const saveConfig = useCallback(async (cfg: DefectDojoConfig) => {
    writeSecretItem(ADAPTER_KEY, JSON.stringify(cfg));
    setConfig(cfg);
  }, []);

  const clearConfig = useCallback(async () => {
    removeSecretItem(ADAPTER_KEY);

    try {
      removeSecretItem(LEGACY_KEY);
    } catch (error) {
      console.warn("[StructuraContext] DefectDojo clearConfig legacy localStorage key", error);
    }
    setConfig(null);
  }, []);

  const isConfigured = Boolean(config?.baseUrl && config?.apiToken);

  return { config, saveConfig, clearConfig, isConfigured };
}
