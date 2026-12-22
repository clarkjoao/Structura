import { describe, expect, it } from "vitest";
import { PanelKind } from "@/features/diagram/enums";
import en from "@/infrastructure/i18n/locales/en.json";
import ptBR from "@/infrastructure/i18n/locales/pt-BR.json";
import {
  PANEL_KINDS,
  getPanelKindDef,
  getPanelKindForAwsService,
  isAwsGroupOnlyService,
} from "./panels";

type KindStrings = Record<string, { label?: string; defaultName?: string }>;

describe("panel kinds", () => {
  it("defines every PanelKind once, with labels in both locales", () => {
    expect(PANEL_KINDS.map((k) => k.id).sort()).toEqual(Object.values(PanelKind).sort());
    for (const kind of PANEL_KINDS) {
      for (const locale of [en, ptBR]) {
        const entry = (locale.panelKinds as KindStrings)[kind.id];
        expect(entry?.label, `${kind.id} label`).toBeTruthy();
        expect(entry?.defaultName, `${kind.id} defaultName`).toBeTruthy();
      }
    }
  });

  it("offers the semantic panels", () => {
    for (const id of [PanelKind.AwsAccount, PanelKind.ControlPlane, PanelKind.ServiceMesh]) {
      expect(getPanelKindDef(id).id).toBe(id);
    }
  });

  it("maps the AWS Account catalog entry to a group-only panel", () => {
    expect(getPanelKindForAwsService("aws-account")).toBe(PanelKind.AwsAccount);
    expect(isAwsGroupOnlyService("aws-account")).toBe(true);
  });
});
