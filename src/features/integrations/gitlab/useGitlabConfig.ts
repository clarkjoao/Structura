import {
  readSecretItem,
  removeSecretItem,
  writeSecretItem,
} from "@/infrastructure/persistence/kvStorage";
import { useCallback, useState } from "react";
import type { GitlabConfig } from "./gitlab.types";

const STORAGE_KEY = "gitlab:config";
const ADAPTER_KEY = `structura_${STORAGE_KEY}`;

export const DEFAULT_GITLAB_CONFIG: GitlabConfig = { baseUrl: "https://gitlab.com", token: "" };

/** Stored GitLab connection, read the same way as the GitHub one. */
export function readGitlabConfig(): GitlabConfig | null {
  try {
    const raw = readSecretItem(ADAPTER_KEY);
    return raw ? (JSON.parse(raw) as GitlabConfig) : null;
  } catch {
    return null;
  }
}

export function useGitlabConfig() {
  const [config, setConfig] = useState<GitlabConfig | null>(readGitlabConfig);

  const saveConfig = useCallback(async (cfg: GitlabConfig) => {
    writeSecretItem(ADAPTER_KEY, JSON.stringify(cfg));
    setConfig(cfg);
  }, []);

  const clearConfig = useCallback(async () => {
    removeSecretItem(ADAPTER_KEY);
    setConfig(null);
  }, []);

  return {
    config,
    saveConfig,
    clearConfig,
    isConfigured: Boolean(config?.baseUrl && config?.token),
  };
}
