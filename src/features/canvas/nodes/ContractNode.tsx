import { memo } from "react";
import { Handle, type Node, type NodeProps } from "@xyflow/react";
import { ArrowRightLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePresenceHighlight } from "@/features/canvas/contexts/PresenceHighlightContext";
import type { ContractField } from "@/features/diagram/model/component.types";
import { useHandleSides } from "../contexts/ReadingDirectionContext";

export type ContractNodeData = {
  elementId: string;
  name: string;
  requestFields: ContractField[];
  responseFields: ContractField[];
  customColor?: string;
  isSelected: boolean;
};

/** A node rendered without data (a bare mount) draws as an empty contract. */
const NO_FIELDS: ContractField[] = [];

const handleClass =
  "!border-background transition-[width,height,background-color,box-shadow] duration-150 !w-2.5 !h-2.5 !bg-muted-foreground";

function FieldRows({ title, fields }: { title: string; fields: ContractField[] }) {
  const { t } = useTranslation();
  return (
    <div className="px-2.5 pt-1">
      <div className="h-[22px] text-[9px] font-semibold uppercase leading-[22px] tracking-widest text-muted-foreground/70">
        {title}
      </div>
      {fields.length === 0 ? (
        <div className="h-[18px] text-[11px] italic leading-[18px] text-muted-foreground/60">
          {t("contract.noFields")}
        </div>
      ) : (
        fields.map((field) => (
          <div
            key={field.id}
            className="flex h-[18px] items-center justify-between gap-2 font-mono text-[11px] leading-[18px]"
          >
            <span className="truncate text-foreground">
              {field.name || t("contract.unnamedField")}
            </span>
            <span className="shrink-0 text-muted-foreground">{field.fieldType}</span>
          </div>
        ))
      )}
    </div>
  );
}

const ContractNode = memo(({ data: d, selected }: NodeProps<Node<ContractNodeData>>) => {
  const isSelected = selected || d.isSelected;
  const sides = useHandleSides();
  const collabHighlight = usePresenceHighlight(d.elementId);
  const { t } = useTranslation();

  return (
    <div
      className={[
        "relative h-full w-full overflow-hidden rounded-lg border-2 bg-card transition-shadow",
        isSelected
          ? "border-primary/70 shadow-[0_0_0_2px_hsl(var(--primary)/0.25)]"
          : "border-border",
      ].join(" ")}
      style={d.customColor ? { borderColor: d.customColor } : undefined}
      aria-label={t("contract.ariaLabel", { name: d.name })}
    >
      <Handle id="target-0" type="target" position={sides.input} className={handleClass} />
      <Handle id="source-0" type="source" position={sides.output} className={handleClass} />

      {collabHighlight && (
        <div
          className="pointer-events-none absolute inset-0 z-10 rounded-lg"
          style={{ boxShadow: `inset 0 0 0 2px ${collabHighlight.color}` }}
        />
      )}

      <div
        className="flex h-9 items-center gap-2 border-b border-border bg-muted/40 px-2.5"
        style={d.customColor ? { backgroundColor: `${d.customColor}33` } : undefined}
      >
        <ArrowRightLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm font-bold text-foreground">
          {d.name || t("contract.unnamed")}
        </span>
      </div>

      <FieldRows title={t("contract.request")} fields={d.requestFields ?? NO_FIELDS} />
      <FieldRows title={t("contract.response")} fields={d.responseFields ?? NO_FIELDS} />
    </div>
  );
});

ContractNode.displayName = "ContractNode";

export default ContractNode;
