import {
  usePanelActions,
  usePanelComponents,
  usePanelDiagram,
  usePanelServices,
  useReadOnlyPanel,
} from "./panelSource";
import { useState, useMemo, useEffect, useRef } from "react";
import { resolveVersionSnapshot } from "@/features/diagram/utils";
import type {
  Component,
  ComponentPatch,
  ComponentType,
  FlowNodeShape,
  ServiceDefinition,
} from "@/features/diagram";
import {
  cloudServiceIdClearingPatch,
  resolveCloudServiceId,
} from "@/features/diagram/model/cloud-service-id";
import {
  isPanelComponent,
  isNoteComponent,
  isDbTableComponent,
  isProcessNodeComponent,
  isSystemType,
  isContainerType,
} from "@/features/diagram/model";
import { cloudRegistry } from "@/features/cloud/registry/cloud.registry";
import CloudIcon from "../../nodes/CloudIcon";
import TabBar, { type Tab } from "./components/TabBar";
import ConnectionsTab from "./components/ConnectionsTab";
import { ServicesTab } from "./components/ServicesTab";
import { useTranslation } from "react-i18next";
import {
  PanelStyleSection,
  ExternalLinksSection,
  FlowchartFieldsSection,
  PositionSection,
} from "./sections";
import { ElementTypeSelect } from "./sections/ElementTypeSelect";
import { KindInspectorTab } from "./components/KindInspectorTab";

import { kindInspectorFor } from "@/features/diagram-kinds/inspector";
import { useKindText } from "@/features/diagram-kinds/useKindText";
import type { KindTranslate } from "@/features/diagram-kinds/kindContext";
import { BoundarySections } from "./sections/BoundarySection";
import { refsOf } from "@/features/diagram/utils/shared";
import { interactionOf, resolveKindPolicy } from "@/features/diagram-kinds/policy";
import { ReferencesTab } from "@/features/canvas/selection-actions/referencesTab.store";
import { canBeReferenced } from "@/features/elements/referencing";
import { isSharedRefComponent } from "@/features/diagram/model/component.guards";
import { toast } from "sonner";
import { serviceEditOf, serviceSeedFromComponent } from "@/features/diagram/utils/service-sync";
import { isComponentType } from "@/features/diagram/model";
import { shouldRenameForCloudIcon } from "./shouldRenameForCloudIcon";
import { usePanelExtensions } from "./panelExtensions.context";
import { KEY, keyIs } from "@/lib/core/keyboard";
import { PanelKind } from "@/features/diagram/enums";
import {
  AdvancedFooter,
  CommitField,
  PANEL_INPUT_CLASS,
  PANEL_LABEL_CLASS,
  PanelHeader,
  PanelSection,
  useElementIdentity,
  useElementMenu,
  useElementTrail,
} from "./shell";

const TAB_IDS: readonly Tab[] = ["kind", "details", "connections", "services"];

function buildComponentSyncPatch(service: ServiceDefinition, component: Component): ComponentPatch {
  const patch: ComponentPatch = {
    name: service.name,
    description: service.description,
    tags: service.tags?.length ? service.tags : undefined,
  };

  if ("technology" in component) {
    patch.technology = service.technology.length ? service.technology.join(", ") : undefined;
  }

  return patch;
}

interface ComponentPanelProps {
  component: Component;
  onClose: () => void;
  updateComponent: (id: string, patch: ComponentPatch) => void;
  removeComponent: (id: string) => void;
  focusTitleTrigger?: number;
  onFocusElement?: (componentId: string) => void;
  /** Collapses or expands a panel the way its canvas button does. */
  onTogglePanelCollapse?: (componentId: string) => void;
}

const ComponentPanel = ({
  component,
  onClose,
  updateComponent,
  removeComponent,
  focusTitleTrigger = 0,
  onFocusElement,
  onTogglePanelCollapse,
}: ComponentPanelProps) => {
  const { t, i18n } = useTranslation();
  const resolveKindText = useKindText();
  const titleInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (focusTitleTrigger > 0) {
      requestAnimationFrame(() => {
        const element = titleInputRef.current;
        if (element) {
          element.focus();
          element.select();
        }
      });
    }
  }, [focusTitleTrigger]);
  const allServices = usePanelServices();
  const readOnly = useReadOnlyPanel();
  const activeDiagram = usePanelDiagram();
  const resolved = useMemo(
    () =>
      activeDiagram
        ? resolveVersionSnapshot(activeDiagram, activeDiagram.activeVersionId ?? null)
        : null,
    [activeDiagram],
  );
  const {
    linkComponentToService,
    updateService,
    linkComponentToDiagram,
    addDiagram,
    updateNodeLayout,
    setNodeZIndex,
    addExternalLink,
    updateExternalLink,
    removeExternalLink,
  } = usePanelActions();
  const isPanel = isPanelComponent(component);
  const isNote = isNoteComponent(component);
  const isDbTable = isDbTableComponent(component);
  const isFlowchart = isProcessNodeComponent(component);
  const isSimple = isPanel || isNote;

  // The diagram kind's own tab for this element (spec guided-editing-surfaces), in kind mode.
  const kindInspector = useMemo(
    () =>
      readOnly
        ? null
        : kindInspectorFor(activeDiagram, component.id, ((key, values) =>
            i18n.t(key, values ?? {})) satisfies KindTranslate),
    [activeDiagram, component.id, readOnly, i18n],
  );
  const hidden = (field: "technology" | "type" | "shape") =>
    kindInspector?.hiddenFields.has(field) ?? false;

  // The tab last used for this type survives switching to another element of it; in a kind's
  // mode it is remembered apart, so the kind's tab opens first until the author leaves it.
  const tabKey = kindInspector ? `${component.type}@kind` : component.type;
  const [storedTab, setStoredTab] = usePanelExtensions().useStoredTab(tabKey);
  const showServices = !readOnly && !isSimple && !isFlowchart;
  // The diagram the panel shows decides: the viewer's own, the editor's active one (ADR-0014).
  const referencesAllowed = interactionOf(resolveKindPolicy(activeDiagram)).references !== false;
  const canCreateRef = canBeReferenced(component);
  const components = usePanelComponents();
  const hasRefs = useMemo(
    () => refsOf(component.id, components).length > 0,
    [component.id, components],
  );
  const showReferences =
    referencesAllowed && !isSharedRefComponent(component) && (canCreateRef || hasRefs);
  // Connections and references are one tab: who this element talks to, and where it is drawn.
  const showConnections = !isSimple || showReferences;
  const tab: Tab = (() => {
    const wanted = TAB_IDS.find((id) => id === storedTab) ?? (kindInspector ? "kind" : "details");
    if (wanted === "kind" && !kindInspector) return "details";
    if (wanted === "connections" && !showConnections) return "details";
    if (wanted === "services" && !showServices) return "details";
    return wanted;
  })();
  const setTab = (next: Tab) => setStoredTab(next);

  // The toolbar's Refs button, or a shared chip picked on the canvas, asks for the tab that
  // holds the references.
  const referencesTab = ReferencesTab.useApi();
  const referencesRequested = ReferencesTab.useSelector((s) => s.requestedFor === component.id);
  useEffect(() => {
    if (!referencesRequested) return;
    referencesTab.getState().clear();
    if (showConnections) setStoredTab("connections");
  }, [referencesRequested, referencesTab, showConnections, setStoredTab]);

  const [tagInput, setTagInput] = useState("");
  const type: ComponentType = component.type;
  const cloudService = resolveCloudServiceId(component) ?? "";
  const flowShape: FlowNodeShape = isFlowchart ? component.flowShape : "rectangle";
  const tags = component.tags ?? [];
  const technology = (component as { technology?: string }).technology ?? "";
  const cloudProvider = cloudRegistry.forType(type);
  const cloudServiceInfo =
    cloudProvider && cloudService ? cloudProvider.getService(cloudService) : null;
  const canCreateLinked =
    isSystemType(component.type) ||
    isContainerType(component.type) ||
    isComponentType(component.type) ||
    cloudRegistry.isCloudType(component.type);
  const linkedService = useMemo(
    () => allServices.find((service) => service.id === component.serviceId) ?? null,
    [allServices, component.serviceId],
  );

  const extensions = usePanelExtensions();
  const { commitKindName, DiagramLinkField } = extensions;
  const textLock = extensions.useTextLock(component.id);

  /**
   * The registry is the golden source of what a linked service lends the element (name,
   * description, technology, tags): editing one of them edits the service, which reaches every
   * element linked to it. Anything else, and every unlinked element, writes to the element.
   */
  const editFields = (patch: ComponentPatch) => {
    const serviceEdit = linkedService ? serviceEditOf(patch) : {};
    if (!linkedService || Object.keys(serviceEdit).length === 0) {
      updateComponent(component.id, patch);
      return;
    }
    updateService(linkedService.id, serviceEdit);
    const rest: Record<string, unknown> = { ...patch };
    for (const key of ["name", "description", "technology", "tags"]) delete rest[key];
    if (Object.keys(rest).length > 0) updateComponent(component.id, rest as ComponentPatch);
  };

  const identity = useElementIdentity(component);
  // In a kind's mode the header names what the element is in the kind (a "Decision", not
  // "Processes"): the selected option the kind draws with an element.
  const kindTypeLabel = (() => {
    for (const section of kindInspector?.sections ?? []) {
      if (section.type !== "choice") continue;
      const option = section.options.find((o) => o.selected && o.element);
      if (option) return resolveKindText(option.label);
    }
    return undefined;
  })();
  const trail = useElementTrail(component);
  const menu = useElementMenu(
    component,
    () => {
      removeComponent(component.id);
      onClose();
    },
    updateComponent,
  );

  const handleCreateLinked = () => {
    const level = isSystemType(component.type) ? "container" : "component";
    const newDiagram = addDiagram(component.name, level, activeDiagram?.domain);
    linkComponentToDiagram(component.id, newDiagram.id);
    toast.success(t("diagramLink.created", { name: newDiagram.name }));
  };

  const syncFromService = (service: ServiceDefinition) => {
    updateComponent(component.id, buildComponentSyncPatch(service, component));
  };

  const commitTags = (updated: string[]) => editFields({ tags: updated });

  const handleRemoveTag = (tag: string) => commitTags(tags.filter((item) => item !== tag));

  const handleCommitTagInput = () => {
    const newTag = tagInput.trim();
    if (!newTag) return;
    if (!tags.includes(newTag)) commitTags([...tags, newTag]);
    setTagInput("");
  };

  const nodeLayout = resolved?.nodeLayouts[component.id];
  const headerName = isDbTable ? component.tableName : component.name;
  const namePlaceholder = isPanel
    ? t("elementPanel.panelHeaderPanel")
    : isNote
      ? t("elementPanel.panelHeaderNote")
      : t("common.unnamedElement");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        icon={identity.icon}
        typeLabel={kindTypeLabel ?? identity.typeLabel}
        name={headerName}
        namePlaceholder={namePlaceholder}
        onCommitName={(value) => {
          // A kind reads its shortcuts in the name first (guided: `? `, `! `, `Lane: `).
          if (component && commitKindName(activeDiagram, component.id, value)) return;
          editFields(isDbTable ? { name: value, tableName: value } : { name: value });
        }}
        nameInputRef={titleInputRef}
        textLock={textLock}
        trail={trail}
        onSelectElement={onFocusElement}
        menu={menu}
        onClose={onClose}
      />
      {(showConnections || showServices || kindInspector) && (
        <TabBar
          active={tab}
          onChange={setTab}
          showConnections={showConnections}
          showServices={showServices}
          {...(kindInspector && { kindTab: resolveKindText(kindInspector.tab) })}
        />
      )}
      {tab === "kind" && kindInspector ? (
        <KindInspectorTab sections={kindInspector.sections} />
      ) : tab === "connections" ? (
        <ConnectionsTab
          componentId={component.id}
          {...(showReferences && { references: { canCreate: canCreateRef && !readOnly } })}
          onFocusElement={onFocusElement}
        />
      ) : tab === "services" ? (
        <ServicesTab
          componentId={component.id}
          elementName={component.name}
          seed={serviceSeedFromComponent(component)}
          serviceId={component.serviceId}
          linkedService={linkedService}
          onSync={() => linkedService && syncFromService(linkedService)}
          onServiceChange={(serviceId) => {
            linkComponentToService(component.id, serviceId ?? undefined);
          }}
        />
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PanelSection title={t("panelShell.sectionWhat")}>
              {linkedService && (
                <p className="rounded-md bg-primary/5 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  {t("serviceLink.golden", { name: linkedService.name })}
                </p>
              )}
              {!isSimple && cloudProvider && cloudServiceInfo && (
                <div className="flex items-center gap-3 rounded-lg bg-secondary p-3">
                  <CloudIcon
                    providerId={cloudProvider.id}
                    iconName={cloudServiceInfo.iconName}
                    size={32}
                  />
                  <div>
                    <p className="text-xs font-semibold text-foreground">{cloudServiceInfo.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {cloudProvider.getCategoryForType(type)?.name}
                    </p>
                  </div>
                </div>
              )}
              {!readOnly && !isSimple && !isDbTable && !isFlowchart && (
                <ElementTypeSelect
                  value={type}
                  onChange={(nextType) => {
                    const nextProvider = cloudRegistry.forType(nextType);
                    updateComponent(component.id, {
                      type: nextType,
                      ...cloudServiceIdClearingPatch(nextProvider ? cloudService : undefined),
                    } as unknown as ComponentPatch);
                  }}
                />
              )}
              {!readOnly && !isSimple && cloudProvider && (
                <div>
                  <label htmlFor="panel-cloud-service" className={PANEL_LABEL_CLASS}>
                    {t("elementPanel.awsServiceLabel")}
                  </label>
                  <select
                    id="panel-cloud-service"
                    value={cloudService}
                    onChange={(event) => {
                      const nextService = event.target.value;
                      const serviceEntry = cloudProvider.getService(nextService);
                      const shouldRename = shouldRenameForCloudIcon({
                        hasCloudCatalogEntry: !!serviceEntry,
                        businessServiceId: component.serviceId,
                        currentName: component.name,
                        defaultNamePrefix: t("common.defaultNamePrefix"),
                      });
                      updateComponent(component.id, {
                        ...cloudServiceIdClearingPatch(nextService),
                        ...(shouldRename && serviceEntry ? { name: serviceEntry.name } : {}),
                      } as unknown as ComponentPatch);
                    }}
                    className={PANEL_INPUT_CLASS}
                  >
                    <option value="">{t("endpointPanel.selectAwsService")}</option>
                    {cloudProvider.services
                      .filter((s) => s.categoryId === type)
                      .map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              {!isSimple && !hidden("technology") && (
                <CommitField
                  label={t("common.technology")}
                  value={technology}
                  addLabel={t("panelShell.addTechnology")}
                  onCommit={(value) =>
                    editFields({ technology: value || undefined } as ComponentPatch)
                  }
                />
              )}
              <CommitField
                label={isNote ? t("endpointPanel.content") : t("common.description")}
                value={component.description}
                multiline
                addLabel={isNote ? undefined : t("panelShell.addDescription")}
                placeholder={isNote ? t("elementPanel.notePlaceholder") : undefined}
                hint={isNote ? t("endpointPanel.markdownHint") : undefined}
                onFocus={textLock.onFocus}
                onBlur={textLock.onBlur}
                onCommit={(value) => editFields({ description: value })}
              />
              {!readOnly && isFlowchart && !(hidden("type") && hidden("shape")) && (
                <FlowchartFieldsSection
                  showType={!hidden("type")}
                  showShape={!hidden("shape")}
                  flowShape={flowShape}
                  onFlowShapeChange={(shape) =>
                    updateComponent(component.id, { flowShape: shape } as ComponentPatch)
                  }
                />
              )}
              {!readOnly && isPanel && !isFlowchart && (
                <PanelStyleSection
                  component={component as Parameters<typeof PanelStyleSection>[0]["component"]}
                  updateComponent={updateComponent}
                  updateNodeLayout={updateNodeLayout}
                  componentNodeLayout={nodeLayout}
                />
              )}
            </PanelSection>
            {!readOnly && isPanel && !isFlowchart && component.panelKind !== PanelKind.Swimlane && (
              <BoundarySections
                component={component}
                updateComponent={updateComponent}
                onTogglePanelCollapse={onTogglePanelCollapse}
              />
            )}
            {!readOnly && !isSimple && !isFlowchart && DiagramLinkField && (
              <PanelSection title={t("panelShell.sectionRelates")}>
                <DiagramLinkField
                  componentId={component.id}
                  label={t("diagramLink.linked")}
                  elementName={component.name}
                  linkedDiagramId={component.linkedDiagramId}
                  canCreate={canCreateLinked}
                  onLink={(diagramId) => linkComponentToDiagram(component.id, diagramId)}
                  onCreateAndLink={handleCreateLinked}
                />
              </PanelSection>
            )}
            {!isSimple && (
              <PanelSection
                title={t("panelShell.sectionMeta")}
                summary={tags.length > 0 ? tags.join(", ") : undefined}
              >
                <div>
                  <span className={PANEL_LABEL_CLASS}>{t("common.tags")}</span>
                  {tags.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1">
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                        >
                          {tag}
                          {!readOnly && (
                            <button
                              type="button"
                              aria-label={t("panelShell.removeTag")}
                              onClick={() => handleRemoveTag(tag)}
                              className="leading-none hover:text-foreground"
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                  {!readOnly && (
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(event) => setTagInput(event.target.value)}
                      onBlur={handleCommitTagInput}
                      onKeyDown={(event) => {
                        if (keyIs(event, KEY.ENTER) && tagInput.trim()) {
                          event.preventDefault();
                          handleCommitTagInput();
                        }
                      }}
                      placeholder={`+ ${t("panelShell.addTag")}`}
                      className={PANEL_INPUT_CLASS}
                    />
                  )}
                </div>
                <ExternalLinksSection
                  componentId={component.id}
                  links={component.externalLinks ?? []}
                  onAdd={(link) => addExternalLink(component.id, link)}
                  onUpdate={(linkId, patch) => updateExternalLink(component.id, linkId, patch)}
                  onRemove={(linkId) => removeExternalLink(component.id, linkId)}
                />
              </PanelSection>
            )}
          </div>
          <AdvancedFooter
            id={component.id}
            zIndex={nodeLayout?.zIndex}
            onCommitZIndex={nodeLayout ? (z) => setNodeZIndex(component.id, z) : undefined}
          >
            <PositionSection
              componentId={component.id}
              nodeLayout={nodeLayout}
              updateNodeLayout={updateNodeLayout}
              isPanel={isPanel || isNote}
            />
          </AdvancedFooter>
        </>
      )}
    </div>
  );
};

export default ComponentPanel;
