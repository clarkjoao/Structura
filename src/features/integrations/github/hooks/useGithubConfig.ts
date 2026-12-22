import {
  readSecretItem,
  removeSecretItem,
  writeSecretItem,
} from "@/infrastructure/persistence/kvStorage";
import { useCallback, useState } from "react";
import type { GithubConfig } from "../github.types";

const STORAGE_KEY = "github:config";
const ADAPTER_KEY = `structura_${STORAGE_KEY}`;

export function useGithubConfig() {
  const [config, setConfig] = useState<GithubConfig | null>(() => {
    try {
      const raw = readSecretItem(ADAPTER_KEY);
      return raw ? (JSON.parse(raw) as GithubConfig) : null;
    } catch {
      return null;
    }
  });

  const saveConfig = useCallback(async (cfg: GithubConfig) => {
    writeSecretItem(ADAPTER_KEY, JSON.stringify(cfg));
    setConfig(cfg);
  }, []);

  const clearConfig = useCallback(async () => {
    removeSecretItem(ADAPTER_KEY);
    setConfig(null);
  }, []);

  const isConfigured = Boolean(config?.baseUrl && config?.token);

  return { config, saveConfig, clearConfig, isConfigured };
}
