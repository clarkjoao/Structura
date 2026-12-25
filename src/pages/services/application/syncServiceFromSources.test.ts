import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceSource, type ServiceDefinition } from "@/features/diagram";

const getRepository = vi.fn();
const getProject = vi.fn();
const getProjectLanguages = vi.fn();
const readSecretItem = vi.fn();
const ddGet = vi.fn();
const mapToServiceDefinition = vi.fn();

vi.mock("@/infrastructure/persistence/kvStorage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/infrastructure/persistence/kvStorage")>()),
  readSecretItem: (key: string) => readSecretItem(key),
}));
vi.mock("@/features/integrations/github/githubClient", () => ({
  createGithubClient: vi.fn(() => ({ getRepository })),
}));
vi.mock("@/features/integrations/gitlab/gitlabClient", () => ({
  createGitlabClient: vi.fn(() => ({ getProject, getProjectLanguages })),
}));
vi.mock("@/features/integrations/gitlab/useGitlabConfig", () => ({
  DEFAULT_GITLAB_CONFIG: { baseUrl: "https://gitlab.com" },
  readGitlabConfig: () => null,
}));
vi.mock("@/features/integrations/defectdojo/defectdojo.client", () => ({
  DefectDojoClient: class {
    get = ddGet;
  },
}));
vi.mock("@/features/integrations/defectdojo/defectdojo.service", () => ({
  mapToServiceDefinition: (p: unknown) => mapToServiceDefinition(p),
}));

import { createGithubClient } from "@/features/integrations/github/githubClient";
import { syncServiceFromSources } from "./syncServiceFromSources";

function service(overrides: Partial<ServiceDefinition> = {}): ServiceDefinition {
  return {
    id: "s1",
    name: "svc",
    description: "",
    technology: [],
    ...overrides,
  } as ServiceDefinition;
}

const ghRepo = {
  id: 7,
  name: "repo-name",
  full_name: "org/repo-name",
  description: "from github",
  html_url: "https://github.com/org/repo-name",
  language: "TypeScript",
  topics: ["web"],
  updated_at: "2024-01-01",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("syncServiceFromSources", () => {
  it("rejects a service that has no linked source at all", async () => {
    await expect(
      syncServiceFromSources({ service: service(), githubConfig: null }),
    ).rejects.toThrow();
    expect(getRepository).not.toHaveBeenCalled();
  });

  it("merges GitHub data into the service without losing existing technology and tags", async () => {
    getRepository.mockResolvedValue(ghRepo);
    const result = await syncServiceFromSources({
      service: service({
        technology: ["Go", "typescript"],
        tags: ["Core", "web"],
        sources: [{ type: ServiceSource.Github, sourceId: "org/repo-name" }],
        repositoryUrl: "https://old",
      }),
      githubConfig: null,
    });
    expect(getRepository).toHaveBeenCalledWith("org/repo-name");
    // case-insensitive dedupe keeps the first spelling and the order
    expect(result.technology).toEqual(["Go", "typescript"]);
    expect(result.tags).toEqual(["Core", "web"]);
    expect(result.repositoryUrl).toBe("https://github.com/org/repo-name");
    expect(result.description).toBe("from github");
    expect(result.sources).toEqual([{ type: ServiceSource.Github, sourceId: "org/repo-name" }]);
    expect(result.metadata?.github).toEqual({
      repoId: 7,
      fullName: "org/repo-name",
      topics: ["web"],
      language: "TypeScript",
      updatedAt: "2024-01-01",
    });
  });

  it("falls back to metadata.github.fullName when there is no source id, and uses the proxy only when enabled", async () => {
    getRepository.mockResolvedValue(ghRepo);
    await syncServiceFromSources({
      service: service({ metadata: { github: { fullName: "org/from-meta" } } as never }),
      githubConfig: {
        baseUrl: "https://ghe/api",
        token: "t",
        useProxy: false,
        proxyUrl: "https://proxy",
      } as never,
    });
    expect(getRepository).toHaveBeenCalledWith("org/from-meta");
    expect(vi.mocked(createGithubClient)).toHaveBeenCalledWith({
      baseUrl: "https://ghe/api",
      token: "t",
      useProxy: false,
      proxyUrl: undefined,
    });
  });

  it("does not call GitHub when the github source carries no identifier", async () => {
    await expect(
      syncServiceFromSources({
        service: service({ sources: [{ type: ServiceSource.Github }] }),
        githubConfig: null,
      }),
    ).rejects.toThrow();
    expect(getRepository).not.toHaveBeenCalled();
  });

  it("syncs from GitLab, ordering languages by size and tolerating a language lookup failure", async () => {
    getProject.mockResolvedValue({
      id: 3,
      name: "gl",
      description: "gl desc",
      web_url: "https://gitlab.com/g/gl",
      path_with_namespace: "g/gl",
      topics: ["t1"],
      last_activity_at: "2024-02-02",
    });
    getProjectLanguages.mockResolvedValue({ Go: 10, Rust: 90 });
    const ok = await syncServiceFromSources({
      service: service({ sources: [{ type: ServiceSource.Gitlab, sourceId: "g/gl" }] }),
      githubConfig: null,
    });
    expect(ok.technology).toEqual(["Rust", "Go"]);
    expect(ok.repositoryUrl).toBe("https://gitlab.com/g/gl");
    expect(ok.metadata?.gitlab).toMatchObject({ projectId: 3, language: "Rust", topics: ["t1"] });

    getProjectLanguages.mockRejectedValue(new Error("403"));
    const failed = await syncServiceFromSources({
      service: service({ sources: [{ type: ServiceSource.Gitlab, sourceId: "g/gl" }] }),
      githubConfig: null,
    });
    expect(failed.technology).toEqual([]);
    expect(failed.metadata?.gitlab?.language).toBeNull();
  });

  it("combines GitHub and GitLab, keeping one source entry per type", async () => {
    getRepository.mockResolvedValue(ghRepo);
    getProject.mockResolvedValue({
      id: 3,
      name: "gl",
      description: "",
      web_url: "https://gitlab.com/g/gl",
      path_with_namespace: "g/gl",
      topics: ["web", "ops"],
      last_activity_at: "x",
    });
    getProjectLanguages.mockResolvedValue({ Go: 1 });
    const result = await syncServiceFromSources({
      service: service({
        sources: [
          { type: ServiceSource.Github, sourceId: "org/repo-name" },
          { type: ServiceSource.Gitlab, sourceId: "g/gl" },
        ],
      }),
      githubConfig: null,
    });
    expect(result.technology).toEqual(["TypeScript", "Go"]);
    expect(result.tags).toEqual(["web", "ops"]);
    expect(result.sources?.map((s) => s.type)).toEqual([
      ServiceSource.Github,
      ServiceSource.Gitlab,
    ]);
  });

  it("reports DefectDojo as not configured instead of calling it", async () => {
    readSecretItem.mockReturnValue(null);
    await expect(
      syncServiceFromSources({
        service: service({ sources: [{ type: ServiceSource.Defectdojo, sourceId: "5" }] }),
        githubConfig: null,
      }),
    ).rejects.toThrow();
    expect(ddGet).not.toHaveBeenCalled();
  });

  it("reads the product id from the DefectDojo product link and prefers the longer name", async () => {
    readSecretItem.mockImplementation((key: string) =>
      key === "structura:defectdojo:config"
        ? JSON.stringify({ baseUrl: "https://dd", apiToken: "k" })
        : null,
    );
    ddGet.mockResolvedValue({ results: [{ id: 42 }] });
    mapToServiceDefinition.mockReturnValue({
      name: "A much longer DefectDojo name",
      description: "dd desc",
      technology: ["Java"],
      tags: ["sec"],
      metadata: { defectdojo: { productId: 42 } },
    });
    const result = await syncServiceFromSources({
      service: service({
        name: "short",
        metadata: { defectdojo: { productLink: "https://dd/product/42/findings" } } as never,
      }),
      githubConfig: null,
    });
    expect(ddGet).toHaveBeenCalledWith("/api/v2/products/", { id: "42" });
    expect(result.name).toBe("A much longer DefectDojo name");
    expect(result.technology).toEqual(["Java"]);
    expect(result.tags).toEqual(["sec"]);
    expect(result.sources).toContainEqual({ type: ServiceSource.Defectdojo, sourceId: "42" });
    expect(result.metadata?.defectdojo).toEqual({ productId: 42 });
  });

  it("treats an empty DefectDojo result as no source", async () => {
    readSecretItem.mockReturnValue(JSON.stringify({ baseUrl: "https://dd", apiToken: "k" }));
    ddGet.mockResolvedValue({ results: [] });
    await expect(
      syncServiceFromSources({
        service: service({ sources: [{ type: ServiceSource.Defectdojo, sourceId: "9" }] }),
        githubConfig: null,
      }),
    ).rejects.toThrow();
  });
});
