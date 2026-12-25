import { useTranslation } from "react-i18next";
import type { CodeElementComponent, ComponentPatch } from "@/features/diagram/model";
import {
  CODE_ELEMENT_KINDS,
  type CodeElementKind,
  type CodeMember,
} from "@/features/diagram/model/component.types";
import { generateId } from "@/features/diagram/utils";
import { useReadOnlyPanel } from "./panelSource";
import {
  CommitField,
  ElementScaffold,
  PANEL_INPUT_CLASS,
  PANEL_LABEL_CLASS,
  PanelSection,
} from "./shell";

interface CodeElementPanelProps {
  component: CodeElementComponent;
  onClose: () => void;
  updateComponent: (id: string, patch: ComponentPatch) => void;
  removeComponent: (id: string) => void;
  focusTitleTrigger?: number;
  onFocusElement?: (componentId: string) => void;
}

/**
 * The members as the user types them: one line each. A line keeps the id of the member that held
 * its position, so an edit does not renumber the rest.
 */
function membersFromText(text: string, previous: readonly CodeMember[]): CodeMember[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line, index) => ({ id: previous[index]?.id ?? generateId("member"), text: line }));
}

export default function CodeElementPanel({
  component,
  onClose,
  updateComponent,
  removeComponent,
  focusTitleTrigger,
  onFocusElement,
}: CodeElementPanelProps) {
  const { t } = useTranslation();
  const readOnly = useReadOnlyPanel();

  return (
    <ElementScaffold
      component={component}
      onClose={onClose}
      updateComponent={updateComponent}
      removeComponent={removeComponent}
      onFocusElement={onFocusElement}
      focusTitleTrigger={focusTitleTrigger}
      namePlaceholder={t("codeElement.unnamed")}
    >
      <PanelSection title={t("panelShell.sectionWhat")}>
        <div>
          <label htmlFor="code-element-kind" className={PANEL_LABEL_CLASS}>
            {t("codeElement.kindLabel")}
          </label>
          {readOnly ? (
            <p className="text-sm text-foreground">
              {t(`codeElement.kinds.${component.codeKind}`)}
            </p>
          ) : (
            <select
              id="code-element-kind"
              value={component.codeKind}
              onChange={(event) =>
                updateComponent(component.id, {
                  codeKind: event.target.value as CodeElementKind,
                })
              }
              className={PANEL_INPUT_CLASS}
            >
              {CODE_ELEMENT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`codeElement.kinds.${kind}`)}
                </option>
              ))}
            </select>
          )}
        </div>

        <CommitField
          label={t("codeElement.membersLabel")}
          value={(component.members ?? []).map((member) => member.text).join("\n")}
          multiline
          addLabel={t("codeElement.addMembers")}
          placeholder={t("codeElement.membersPlaceholder")}
          onCommit={(value) =>
            updateComponent(component.id, {
              members: membersFromText(value, component.members ?? []),
            })
          }
        />

        <CommitField
          label={t("common.description")}
          value={component.description ?? ""}
          multiline
          addLabel={t("panelShell.addDescription")}
          onCommit={(value) => updateComponent(component.id, { description: value })}
        />
      </PanelSection>
    </ElementScaffold>
  );
}
