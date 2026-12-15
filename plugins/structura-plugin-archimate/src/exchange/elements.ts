/**
 * The ArchiMate 3.2 vocabulary this plugin knows: the element types by layer, and the relationship
 * types. Names are the Open Group Model Exchange File Format's `xsi:type` values.
 */

export const PLUGIN_ID = "structura-plugin-archimate";

export type LayerId =
  | "strategy"
  | "business"
  | "application"
  | "technology"
  | "physical"
  | "motivation"
  | "implementation"
  | "other";

export interface Layer {
  id: LayerId;
  en: string;
  ptBR: string;
  light: string;
  dark: string;
}

/** The layers, with the colours ArchiMate's notation gives them. */
export const LAYERS: readonly Layer[] = [
  { id: "strategy", en: "Strategy", ptBR: "Estratégia", light: "#c9962c", dark: "#e0b455" },
  { id: "business", en: "Business", ptBR: "Negócio", light: "#b8a000", dark: "#e3cc3a" },
  { id: "application", en: "Application", ptBR: "Aplicação", light: "#2a8fb0", dark: "#5fc0de" },
  { id: "technology", en: "Technology", ptBR: "Tecnologia", light: "#4f9a3a", dark: "#7fcb68" },
  { id: "physical", en: "Physical", ptBR: "Física", light: "#3f8a5a", dark: "#6dbd8a" },
  { id: "motivation", en: "Motivation", ptBR: "Motivação", light: "#8a62b8", dark: "#b393db" },
  {
    id: "implementation",
    en: "Implementation and migration",
    ptBR: "Implementação e migração",
    light: "#d98a8a",
    dark: "#eeb0b0",
  },
  { id: "other", en: "Other", ptBR: "Outros", light: "#6b7280", dark: "#a0a7b4" },
];

/** What an element's icon draws; the layer gives its colour. */
export type Motif =
  | "actor"
  | "role"
  | "collaboration"
  | "interface"
  | "process"
  | "function"
  | "interaction"
  | "event"
  | "service"
  | "object"
  | "component"
  | "node"
  | "device"
  | "software"
  | "network"
  | "path"
  | "artifact"
  | "equipment"
  | "facility"
  | "material"
  | "stakeholder"
  | "driver"
  | "assessment"
  | "goal"
  | "outcome"
  | "principle"
  | "requirement"
  | "constraint"
  | "meaning"
  | "value"
  | "resource"
  | "capability"
  | "valuestream"
  | "course"
  | "product"
  | "contract"
  | "representation"
  | "workpackage"
  | "deliverable"
  | "plateau"
  | "gap"
  | "location"
  | "grouping";

export interface ElementType {
  /** The `xsi:type` in the exchange file. */
  xsi: string;
  /** What the catalog shows (a proper noun, as ArchiMate spells it). */
  name: string;
  layer: LayerId;
  motif: Motif;
}

const e = (xsi: string, name: string, layer: LayerId, motif: Motif): ElementType => ({
  xsi,
  name,
  layer,
  motif,
});

export const ELEMENT_TYPES: readonly ElementType[] = [
  e("Resource", "Resource", "strategy", "resource"),
  e("Capability", "Capability", "strategy", "capability"),
  e("ValueStream", "Value stream", "strategy", "valuestream"),
  e("CourseOfAction", "Course of action", "strategy", "course"),

  e("BusinessActor", "Business actor", "business", "actor"),
  e("BusinessRole", "Business role", "business", "role"),
  e("BusinessCollaboration", "Business collaboration", "business", "collaboration"),
  e("BusinessInterface", "Business interface", "business", "interface"),
  e("BusinessProcess", "Business process", "business", "process"),
  e("BusinessFunction", "Business function", "business", "function"),
  e("BusinessInteraction", "Business interaction", "business", "interaction"),
  e("BusinessEvent", "Business event", "business", "event"),
  e("BusinessService", "Business service", "business", "service"),
  e("BusinessObject", "Business object", "business", "object"),
  e("Contract", "Contract", "business", "contract"),
  e("Representation", "Representation", "business", "representation"),
  e("Product", "Product", "business", "product"),

  e("ApplicationComponent", "Application component", "application", "component"),
  e("ApplicationCollaboration", "Application collaboration", "application", "collaboration"),
  e("ApplicationInterface", "Application interface", "application", "interface"),
  e("ApplicationFunction", "Application function", "application", "function"),
  e("ApplicationInteraction", "Application interaction", "application", "interaction"),
  e("ApplicationProcess", "Application process", "application", "process"),
  e("ApplicationEvent", "Application event", "application", "event"),
  e("ApplicationService", "Application service", "application", "service"),
  e("DataObject", "Data object", "application", "object"),

  e("Node", "Node", "technology", "node"),
  e("Device", "Device", "technology", "device"),
  e("SystemSoftware", "System software", "technology", "software"),
  e("TechnologyCollaboration", "Technology collaboration", "technology", "collaboration"),
  e("TechnologyInterface", "Technology interface", "technology", "interface"),
  e("Path", "Path", "technology", "path"),
  e("CommunicationNetwork", "Communication network", "technology", "network"),
  e("TechnologyFunction", "Technology function", "technology", "function"),
  e("TechnologyProcess", "Technology process", "technology", "process"),
  e("TechnologyInteraction", "Technology interaction", "technology", "interaction"),
  e("TechnologyEvent", "Technology event", "technology", "event"),
  e("TechnologyService", "Technology service", "technology", "service"),
  e("Artifact", "Artifact", "technology", "artifact"),

  e("Equipment", "Equipment", "physical", "equipment"),
  e("Facility", "Facility", "physical", "facility"),
  e("DistributionNetwork", "Distribution network", "physical", "network"),
  e("Material", "Material", "physical", "material"),

  e("Stakeholder", "Stakeholder", "motivation", "stakeholder"),
  e("Driver", "Driver", "motivation", "driver"),
  e("Assessment", "Assessment", "motivation", "assessment"),
  e("Goal", "Goal", "motivation", "goal"),
  e("Outcome", "Outcome", "motivation", "outcome"),
  e("Principle", "Principle", "motivation", "principle"),
  e("Requirement", "Requirement", "motivation", "requirement"),
  e("Constraint", "Constraint", "motivation", "constraint"),
  e("Meaning", "Meaning", "motivation", "meaning"),
  e("Value", "Value", "motivation", "value"),

  e("WorkPackage", "Work package", "implementation", "workpackage"),
  e("Deliverable", "Deliverable", "implementation", "deliverable"),
  e("ImplementationEvent", "Implementation event", "implementation", "event"),
  e("Plateau", "Plateau", "implementation", "plateau"),
  e("Gap", "Gap", "implementation", "gap"),

  e("Location", "Location", "other", "location"),
  e("Grouping", "Grouping", "other", "grouping"),
];

const BY_XSI = new Map(ELEMENT_TYPES.map((type) => [type.xsi, type]));
export const elementByXsi = (xsi: string): ElementType | undefined => BY_XSI.get(xsi);

/** `BusinessActor` → `business-actor`: the catalog service id, and the end of the node type. */
export const slugOf = (xsi: string): string =>
  xsi.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

const BY_SLUG = new Map(ELEMENT_TYPES.map((type) => [slugOf(type.xsi), type]));

/**
 * A pack's element types are its categories (`<pluginId>/<layer>`) and the service is the catalog
 * entry on the component (`cloudServiceId`, the slug), so an ArchiMate element is both.
 */
export const componentTypeOf = (type: ElementType): string => `${PLUGIN_ID}/${type.layer}`;

/** The element type a component of this plugin stands for, from its type and catalog service. */
export function elementOfComponent(
  componentType: string,
  cloudServiceId: string | null | undefined,
): ElementType | undefined {
  if (!componentType.startsWith(`${PLUGIN_ID}/`) || !cloudServiceId) return undefined;
  return BY_SLUG.get(cloudServiceId);
}

export const RELATIONSHIP_TYPES = [
  "Composition",
  "Aggregation",
  "Assignment",
  "Realization",
  "Serving",
  "Access",
  "Influence",
  "Triggering",
  "Flow",
  "Specialization",
  "Association",
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

const BY_RELATIONSHIP = new Map(RELATIONSHIP_TYPES.map((type) => [type.toLowerCase(), type]));
export const relationshipByWord = (word: string | null | undefined): RelationshipType | undefined =>
  BY_RELATIONSHIP.get((word ?? "").trim().toLowerCase());
