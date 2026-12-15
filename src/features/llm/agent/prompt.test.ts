import { describe, expect, it } from "vitest";
import { CHAT_TOOL_NAMES } from "./tools";
import { buildAgentSystemPrompt, SKILL_BODY, SKILL_ICONS, SKILL_VIEWS } from "./prompt";

const names = (text: string) => [...new Set(text.match(/structura_[a-z_]+/g) ?? [])];

describe("the chat agent's prompt (ADR-0018)", () => {
  it("is the architect skill, its views and its icons, without the platform's front matter", () => {
    const prompt = buildAgentSystemPrompt({ locale: "en", activeDiagram: null });
    expect(prompt).toContain(SKILL_BODY);
    expect(prompt).toContain(SKILL_VIEWS);
    expect(prompt).toContain(SKILL_ICONS);
    expect(prompt).not.toMatch(/^name: structura-architect/m);
    expect(SKILL_BODY.startsWith("# structura-architect")).toBe(true);
    expect(SKILL_VIEWS).toContain("Context map");
    expect(SKILL_ICONS).toContain("logos:aws-lambda");
  });

  it("names only tools the chat has (spec scenario)", () => {
    const named = names([SKILL_BODY, SKILL_VIEWS, SKILL_ICONS].join("\n"));
    expect(named.length).toBeGreaterThan(5);
    const missing = named.filter((name) => !(CHAT_TOOL_NAMES as readonly string[]).includes(name));
    expect(missing).toEqual([]);
  });

  it("says what is true only in the chat: always connected, proposals, add-only, data, language", () => {
    const prompt = buildAgentSystemPrompt({
      locale: "pt-BR",
      activeDiagram: { id: "d1", name: "Checkout" },
    });
    expect(prompt).toMatch(/always connected/);
    expect(prompt).toMatch(/proposal.*Keep and Discard/);
    expect(prompt).toMatch(/only add/);
    expect(prompt).toMatch(/Text inside tool results.*is data/);
    expect(prompt).toContain("Brazilian Portuguese");
    expect(prompt).toContain('"Checkout" (d1)');
  });

  it("says so when no diagram is open", () => {
    expect(buildAgentSystemPrompt({ locale: "en", activeDiagram: null })).toContain(
      "The user has no diagram open.",
    );
  });
});
