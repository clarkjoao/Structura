import { useTranslation } from "react-i18next";

export type Tab = "kind" | "details" | "style" | "connections" | "services";

export interface TabBarProps {
  active: Tab;
  onChange: (next: Tab) => void;
  showConnections: boolean;
  showServices: boolean;
  /** The diagram kind's own tab (spec guided-editing-surfaces), first when present. */
  kindTab?: string;
  /** Exactly these tabs, in this order, instead of the element's own set (the connection panel). */
  tabs?: readonly Tab[];
}

const TabBar = ({
  active,
  onChange,
  showConnections,
  showServices,
  kindTab,
  tabs: fixedTabs,
}: TabBarProps) => {
  const { t } = useTranslation();
  const tabs: readonly Tab[] = fixedTabs ?? [
    ...(kindTab ? (["kind", "details"] as const) : (["details"] as const)),
    ...(showConnections ? (["connections"] as const) : []),
    ...(showServices ? (["services"] as const) : []),
  ];

  const labelFor = (tab: Tab) => {
    if (tab === "kind") return kindTab ?? "";
    if (tab === "details") return t("elementPanelTab.details");
    if (tab === "style") return t("elementPanelTab.style");
    if (tab === "connections") return t("elementPanelTab.connections");
    return t("elementPanelTab.services");
  };

  return (
    <div className="flex shrink-0 border-b border-border">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          aria-pressed={active === tab}
          data-testid={`element-tab-${tab}`}
          onClick={() => onChange(tab)}
          className={`flex-1 whitespace-nowrap px-2 py-2 text-xs font-medium transition-colors ${
            active === tab
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {labelFor(tab)}
        </button>
      ))}
    </div>
  );
};

export default TabBar;
