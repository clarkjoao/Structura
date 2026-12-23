import { Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ComponentPatch, ContractComponent, ContractField } from "@/features/diagram/model";
import { generateId } from "@/features/diagram/utils";
import { useReadOnlyPanel } from "./panelSource";
import { CommitField, ElementScaffold, PanelSection } from "./shell";

interface ContractPanelProps {
  component: ContractComponent;
  onClose: () => void;
  updateComponent: (id: string, patch: ComponentPatch) => void;
  removeComponent: (id: string) => void;
  focusTitleTrigger?: number;
  onFocusElement?: (componentId: string) => void;
}

interface FieldListProps {
  title: string;
  fields: ContractField[];
  onChange: (next: ContractField[]) => void;
}

function FieldList({ title, fields, onChange }: FieldListProps) {
  const { t } = useTranslation();
  const readOnly = useReadOnlyPanel();

  const patchField = (id: string, patch: Partial<ContractField>) =>
    onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          {title}
          <span className="ml-1 font-normal text-muted-foreground/60">({fields.length})</span>
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={() =>
              onChange([...fields, { id: generateId("field"), name: "", fieldType: "string" }])
            }
            className="flex items-center gap-1 text-[11px] text-primary hover:underline"
          >
            <Plus className="h-3 w-3" />
            {t("contract.addField")}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-1">
        {fields.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-2 py-3 text-center text-[11px] italic text-muted-foreground">
            {t("contract.noFields")}
          </p>
        ) : (
          fields.map((field) => (
            <div key={field.id} className="flex items-center gap-1.5">
              <CommitField
                ariaLabel={t("contract.fieldName")}
                placeholder={t("contract.fieldName")}
                value={field.name}
                mono
                className="min-w-0 flex-1"
                onCommit={(name) => patchField(field.id, { name })}
              />
              <CommitField
                ariaLabel={t("contract.fieldType")}
                placeholder={t("contract.fieldType")}
                value={field.fieldType}
                mono
                className="w-24 shrink-0"
                onCommit={(fieldType) => patchField(field.id, { fieldType })}
              />
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onChange(fields.filter((f) => f.id !== field.id))}
                  className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label={t("contract.removeField")}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function ContractPanel({
  component,
  onClose,
  updateComponent,
  removeComponent,
  focusTitleTrigger = 0,
  onFocusElement,
}: ContractPanelProps) {
  const { t } = useTranslation();

  return (
    <ElementScaffold
      component={component}
      onClose={onClose}
      updateComponent={updateComponent}
      removeComponent={removeComponent}
      onFocusElement={onFocusElement}
      focusTitleTrigger={focusTitleTrigger}
      namePlaceholder={t("contract.panelTitle")}
    >
      <PanelSection title={t("panelShell.sectionWhat")}>
        <CommitField
          label={t("common.description")}
          value={component.description ?? ""}
          multiline
          addLabel={t("panelShell.addDescription")}
          onCommit={(value) => updateComponent(component.id, { description: value })}
        />
        <FieldList
          title={t("contract.request")}
          fields={component.requestFields}
          onChange={(requestFields) => updateComponent(component.id, { requestFields })}
        />
        <FieldList
          title={t("contract.response")}
          fields={component.responseFields}
          onChange={(responseFields) => updateComponent(component.id, { responseFields })}
        />
      </PanelSection>
    </ElementScaffold>
  );
}
