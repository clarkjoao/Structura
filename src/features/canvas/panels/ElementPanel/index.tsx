import {
  usePanelActions,
  usePanelComponent,
  usePanelComponents,
  usePanelConnections,
  useReadOnlyPanel,
} from "./panelSource";
import { isSharedRefComponent } from "@/features/diagram/model/component.guards";
import { resolveShared } from "@/features/diagram/utils/shared";
import { LayoutDashboard } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CollabEditingWarning } from "@/features/collaboration";
import type { Node } from "@xyflow/react";
import { PluginPanelSlot } from "@/features/plugins/components/PluginPanelSlot";
import { MultiSelectPanel } from "../MultiSelectPanel";
import { getElement } from "@/features/elements/element.registry";
import { COMPONENT_TYPE_UNKNOWN } from "@/features/diagram";
import { resolveNodeDescriptor } from "../../nodes/node-types";
import ComponentPanel from "./ComponentPanel";
import ConnectionPanel from "./ConnectionPanel";
import MultiEdgePanel from "./MultiEdgePanel";
import DiagramPanel from "./DiagramPanel";
import { PanelFrame } from "./shell";
import { FocusTrailBackContext } from "./shell/focusTrailBack.context";
import { VersionConflictNotice } from "./components/VersionConflictNotice";
import { VersionChangesNotice } from "./components/VersionChangesNotice";

interface Props {
  selectedElementId: string | null;
  selectedEdgeId: string | null;
  /** Every selected connection; more than one opens the batch panel. */
  selectedEdgeIds?: string[];
  selectedNodeIds?: string[];
  selectedNodes?: Node[];
  focusTitleTrigger?: number;
  onFocusElement?: (componentId: string) => void;
  /** Goes back along the focus trail; the header shows the button while there is a trail. */
  onFocusBack?: () => void;
  onTogglePanelCollapse?: (componentId: string) => void;
  onClose: () => void;
}

const ElementPanelBody = ({
  selectedElementId,
  selectedEdgeId,
  selectedEdgeIds = [],
  selectedNodeIds = [],
  selectedNodes = [],
  focusTitleTrigger = 0,
  onFocusElement,
  onTogglePanelCollapse,
  onClose,
}: Props) => {
  const { t } = useTranslation();
  const readOnly = useReadOnlyPanel();
  const selected = usePanelComponent(selectedElementId ?? "");
  const resolvedComponents = usePanelComponents();
  // A reference has no data of its own: selecting it inspects — and edits —
  // the shared element it stands for.
  const component =
    selected && isSharedRefComponent(selected)
      ? (resolvedComponents[resolveShared(selected.id, resolvedComponents)] ?? selected)
      : selected;
  const connections = usePanelConnections();
  const { updateComponent, removeComponent, updateConnection, removeConnection, groupNodes } =
    usePanelActions();

  if (selectedNodes.length > 1) {
    return <MultiSelectPanel selectedNodes={selectedNodes} onClose={onClose} />;
  }

  if (selectedEdgeIds.length > 1) {
    return (
      <PanelFrame>
        <MultiEdgePanel edgeIds={selectedEdgeIds} onClose={onClose} />
      </PanelFrame>
    );
  }

  if (selectedEdgeId) {
    const conn = connections[selectedEdgeId];
    if (!conn) return null;
    return (
      <PanelFrame>
        {!readOnly && <CollabEditingWarning elementId={selectedEdgeId} />}
        <VersionConflictNotice elementId={selectedEdgeId} />
        <VersionChangesNotice elementId={selectedEdgeId} />
        <ConnectionPanel
          conn={conn}
          onClose={onClose}
          updateConnection={updateConnection}
          removeConnection={removeConnection}
          focusTitleTrigger={focusTitleTrigger}
          onFocusElement={onFocusElement}
        />
      </PanelFrame>
    );
  }

  if (selectedElementId && component) {
    // Registered elements answer first; the guard chain below still owns every
    // type that has not migrated.
    // What the canvas draws as unknown (a removed type, an absent plugin's) gets the unknown
    // element's panel too, never the generic one with fields that do not apply.
    const descriptor =
      getElement(component.type) ??
      (resolveNodeDescriptor(component).rfType === COMPONENT_TYPE_UNKNOWN
        ? getElement(COMPONENT_TYPE_UNKNOWN)
        : undefined);
    const RegisteredPanel = descriptor?.inspector.panel;
    if (RegisteredPanel) {
      return (
        <PanelFrame>
          {!readOnly && <CollabEditingWarning elementId={selectedElementId} />}
          <VersionConflictNotice elementId={selectedElementId} />
          <VersionChangesNotice elementId={selectedElementId} />
          <RegisteredPanel
            component={component}
            onClose={onClose}
            updateComponent={updateComponent}
            removeComponent={removeComponent}
            focusTitleTrigger={focusTitleTrigger}
            onFocusElement={onFocusElement}
          />
        </PanelFrame>
      );
    }

    const canGroup = !readOnly && selectedNodeIds.length >= 2;

    return (
      <PanelFrame>
        {!readOnly && <CollabEditingWarning elementId={selectedElementId} />}
        <VersionConflictNotice elementId={selectedElementId} />
        <VersionChangesNotice elementId={selectedElementId} />
        {canGroup && (
          <div className="flex items-center gap-2 p-2 border-b border-border bg-secondary/30">
            <button
              type="button"
              onClick={() => {
                const id = groupNodes(selectedNodeIds);
                if (id) onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              {t("multiSelect.group")}
            </button>
          </div>
        )}
        <ComponentPanel
          component={component}
          onClose={onClose}
          updateComponent={updateComponent}
          removeComponent={removeComponent}
          focusTitleTrigger={focusTitleTrigger}
          onFocusElement={onFocusElement}
          onTogglePanelCollapse={onTogglePanelCollapse}
        />
        {!readOnly && (
          <div className="shrink-0 overflow-y-auto p-2 empty:hidden">
            <PluginPanelSlot slot="element-inspector" selectionIds={[selectedElementId]} />
          </div>
        )}
      </PanelFrame>
    );
  }

  return (
    <PanelFrame>
      <DiagramPanel />
    </PanelFrame>
  );
};

const ElementPanel = ({ onFocusBack, ...props }: Props) => (
  <FocusTrailBackContext.Provider value={onFocusBack ?? null}>
    <ElementPanelBody {...props} />
  </FocusTrailBackContext.Provider>
);

export default ElementPanel;
