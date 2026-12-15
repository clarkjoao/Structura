import { useCallback, useEffect, useMemo, useState } from "react";
import { listModels, type ModelInfo } from "../../connections/models";
import type { EndpointSource } from "../../connections/endpoints";
import { getPreset } from "../../connections/presets";

export type ModelListStatus = "idle" | "loading" | "ready" | "failed";

/**
 * The endpoint's models for the picker (ADR-0019), asked after the key is set. Optional: a failure leaves the status "failed"
 * and the form saves all the same; the bundled list and a typed id remain.
 */
export function useModelList(source: EndpointSource, enabled: boolean) {
  const [state, setState] = useState<{ status: ModelListStatus; models: ModelInfo[] }>({
    status: "idle",
    models: [],
  });
  const [nonce, setNonce] = useState(0);

  // The list depends on where it is asked and on the key; not on every keystroke elsewhere.
  const { provider, preset, baseUrl, authHeader, apiKey } = source;
  const stable = useMemo(
    () => ({ provider, preset, baseUrl, authHeader, apiKey }),
    [provider, preset, baseUrl, authHeader, apiKey],
  );
  // The key comes first: the list is asked only once there is one (a local server has none).
  const askable =
    enabled && (stable.apiKey.trim() !== "" || getPreset(stable.preset)?.local === true);

  useEffect(() => {
    if (!askable) {
      setState({ status: "idle", models: [] });
      return;
    }
    const controller = new AbortController();
    setState((previous) => ({ ...previous, status: "loading" }));
    const timer = setTimeout(() => {
      void listModels(stable, { signal: controller.signal, force: nonce > 0 }).then((result) => {
        if (controller.signal.aborted) return;
        setState(
          result.ok ? { status: "ready", models: result.models } : { status: "failed", models: [] },
        );
      });
    }, 700);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [askable, stable, nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, refresh };
}
