import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useGithubConfig } from "./useGithubConfig";

const KEY = "structura_github:config";
const cfg = { baseUrl: "https://api.github.com", token: "ghp_secret" };

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("useGithubConfig", () => {
  it("keeps the token in the session, not in localStorage", async () => {
    const { result } = renderHook(() => useGithubConfig());
    await act(async () => {
      await result.current.saveConfig(cfg);
    });
    expect(sessionStorage.getItem(KEY)).toContain("ghp_secret");
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(result.current.isConfigured).toBe(true);
  });

  it("picks up a config an earlier build stored in localStorage and moves it", () => {
    localStorage.setItem(KEY, JSON.stringify(cfg));
    const { result } = renderHook(() => useGithubConfig());
    expect(result.current.config?.token).toBe("ghp_secret");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("clearConfig removes it everywhere", async () => {
    sessionStorage.setItem(KEY, JSON.stringify(cfg));
    const { result } = renderHook(() => useGithubConfig());
    await act(async () => {
      await result.current.clearConfig();
    });
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});
