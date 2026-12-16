import { useReadOnlyPanel } from "./panelSource";
import {
  usePanelActions,
  usePanelAllComponents,
  usePanelDiagram,
  usePanelFlows,
} from "./panelSource";
import { X } from "lucide-react";
import { generateId } from "@/features/diagram/utils";
import type {
  ApiGroupComponent,
  ApiProtocol,
  ComponentPatch,
  EndpointComponent,
} from "@/features/diagram";
import { isEndpointComponent } from "@/features/diagram/model";
import { CommitField, ElementScaffold, PanelSection } from "./shell";
import { PROTOCOL_COLORS, METHOD_COLORS } from "../../nodes/ApiGroupNode/constants";
import { useTranslation } from "react-i18next";

const PROTOCOLS: ApiProtocol[] = ["REST", "gRPC", "GraphQL", "WebSocket"];
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "EVENT"] as const;

interface ApiGroupPanelProps {
  component: ApiGroupComponent;
  onClose: () => void;
  updateComponent: (id: string, patch: ComponentPatch) => void;
  removeComponent: (id: string) => void;
  focusTitleTrigger?: number;
  onFocusElement?: (componentId: string) => void;
}

export default function ApiGroupPanel({
  component,
  onClose,
  updateComponent,
  removeComponent,
  focusTitleTrigger,
  onFocusElement,
}: ApiGroupPanelProps) {
  const { t } = useTranslation();
  const readOnly = useReadOnlyPanel();
  const diagram = usePanelDiagram();
  const allComponents = usePanelAllComponents();
  const flows = usePanelFlows();
  const { addComponent } = usePanelActions();
  const availableFlows = flows.map((f) => ({ id: f.id, name: f.name }));

  const endpoints = allComponents
    .filter((c) => c.parentId === component.id && isEndpointComponent(c))
    .sort((a, b) => {
      const ay = diagram?.nodeLayouts[a.id]?.y ?? 0;
      const by = diagram?.nodeLayouts[b.id]?.y ?? 0;
      return ay - by;
    }) as EndpointComponent[];

  return (
    <ElementScaffold
      component={component}
      onClose={onClose}
      updateComponent={updateComponent}
      removeComponent={removeComponent}
      onFocusElement={onFocusElement}
      focusTitleTrigger={focusTitleTrigger}
      name={component.serviceName}
      nameToPatch={(value) => ({ serviceName: value })}
      namePlaceholder={t("apiGroup.orderServicePlaceholder")}
      sizable
    >
      <PanelSection title={t("panelShell.sectionWhat")}>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {t("apiGroup.protocolLabel")}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {PROTOCOLS.filter((p) => !readOnly || p === component.protocol).map((p) => (
              <button
                key={p}
                type="button"
                disabled={readOnly}
                onClick={() => updateComponent(component.id, { protocol: p })}
                className={`rounded px-2 py-1 text-[10px] font-bold transition-colors border-l-4 ${
                  component.protocol === p
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-foreground hover:bg-surface-hover"
                }`}
                style={{ borderLeftColor: PROTOCOL_COLORS[p] }}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <div>
          <CommitField
            label={t("apiGroup.basePathLabel")}
            mono
            value={component.basePath}
            onCommit={(value) => updateComponent(component.id, { basePath: value })}
            placeholder={t("apiGroup.basePathPlaceholder")}
          />
        </div>
        <div>
          <CommitField
            label={t("apiGroup.slaRateLimitLabel")}
            value={component.sla ?? ""}
            onCommit={(value) => updateComponent(component.id, { sla: value || undefined })}
            placeholder={t("apiGroup.slaPlaceholder")}
          />
          {!readOnly && (
            <p className="text-[10px] text-muted-foreground mt-0.5">{t("apiGroup.slaHint")}</p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {t("apiGroup.endpointsCount", { count: endpoints.length })}
          </label>
          <div className="space-y-1.5">
            {endpoints.map((ep) => (
              <div
                key={ep.id}
                className="flex items-center gap-2 p-2 rounded-md bg-secondary/50 border border-border group"
              >
                {readOnly ? (
                  <span
                    className="shrink-0 rounded px-1 py-0.5 text-[10px] font-bold text-white"
                    style={{ backgroundColor: METHOD_COLORS[ep.method] ?? "#888" }}
                  >
                    {ep.method}
                  </span>
                ) : (
                  <select
                    value={ep.method}
                    onChange={(e) =>
                      updateComponent(ep.id, {
                        method: e.target.value as EndpointComponent["method"],
                      })
                    }
                    className="text-[10px] font-bold rounded px-1 py-0.5 text-white border-0 cursor-pointer shrink-0"
                    style={{ backgroundColor: METHOD_COLORS[ep.method] ?? "#888" }}
                  >
                    {HTTP_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
                <div className="min-w-0 flex-1">
                  <CommitField
                    mono
                    value={ep.path}
                    onCommit={(value) => updateComponent(ep.id, { path: value })}
                    placeholder={t("apiGroup.pathPlaceholder")}
                  />
                </div>
                {readOnly ? (
                  <span className="max-w-[80px] shrink-0 truncate text-[10px] text-muted-foreground">
                    {availableFlows.find((f) => f.id === ep.handlers?.[0]?.flowId)?.name}
                  </span>
                ) : (
                  <select
                    value={ep.handlers?.[0]?.flowId ?? ""}
                    onChange={(e) => {
                      const flowId = e.target.value || undefined;
                      const handlers = flowId
                        ? [
                            {
                              id: ep.handlers?.[0]?.id ?? generateId("handler"),
                              label: t("apiGroup.defaultHandlerLabel"),
                              flowId,
                            },
                          ]
                        : [];
                      updateComponent(ep.id, { handlers } as ComponentPatch);
                    }}
                    className="text-[10px] bg-secondary border border-border rounded px-1.5 py-0.5 text-muted-foreground max-w-[80px] truncate shrink-0"
                    title={t("apiGroup.associateFlowTitle")}
                  >
                    <option value="">{t("apiGroup.noFlowOption")}</option>
                    {availableFlows.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => removeComponent(ep.id)}
                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all shrink-0 p-0.5"
                    title={t("apiGroup.removeEndpointTitle")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => addComponent("endpoint", t("canvas.newEndpoint"), component.id)}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-2 text-xs font-medium text-foreground hover:bg-surface-hover transition-colors"
            >
              {t("apiGroup.addEndpoint")}
            </button>
          )}
        </div>
      </PanelSection>
    </ElementScaffold>
  );
}
