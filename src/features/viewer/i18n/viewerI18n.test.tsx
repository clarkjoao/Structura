import { render, screen } from "@testing-library/react";
import { useTranslation } from "react-i18next";
import { describe, expect, it } from "vitest";
import i18n from "@/infrastructure/i18n";
import en from "@/infrastructure/i18n/locales/en.json";
import ptBR from "@/infrastructure/i18n/locales/pt-BR.json";
import { ViewerI18nProvider } from "./viewerI18n";
import { resolveViewerLocale } from "./viewerLocale";

function Probe() {
  const { t } = useTranslation();
  return <p data-testid="text">{t("common.unnamedElement")}</p>;
}

describe("the viewer's own translator", () => {
  it("speaks the language the host passes, whatever the app's is", async () => {
    await i18n.changeLanguage("en");
    render(
      <ViewerI18nProvider locale="pt-BR">
        <Probe />
      </ViewerI18nProvider>,
    );
    expect(screen.getByTestId("text").textContent).toBe(ptBR.common.unnamedElement);
    expect(i18n.language).toBe("en");
  });

  it("follows the locale prop and leaves the host's language alone", async () => {
    await i18n.changeLanguage("pt-BR");
    const view = render(
      <ViewerI18nProvider locale="en">
        <Probe />
      </ViewerI18nProvider>,
    );
    expect(screen.getByTestId("text").textContent).toBe(en.common.unnamedElement);
    view.rerender(
      <ViewerI18nProvider locale="pt-BR">
        <Probe />
      </ViewerI18nProvider>,
    );
    expect(screen.getByTestId("text").textContent).toBe(ptBR.common.unnamedElement);
    expect(i18n.language).toBe("pt-BR");
    await i18n.changeLanguage("en");
  });

  it("resolves a host's language tag to one the viewer ships", () => {
    expect(resolveViewerLocale("pt")).toBe("pt-BR");
    expect(resolveViewerLocale("pt-br")).toBe("pt-BR");
    expect(resolveViewerLocale("en-US")).toBe("en");
    expect(resolveViewerLocale("de")).toBe("en");
    expect(resolveViewerLocale(undefined)).toBe("en");
  });
});
