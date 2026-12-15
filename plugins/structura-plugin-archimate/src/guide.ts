/**
 * The ArchiMate language's guide for agents (plugin API 1.23). English, Markdown. It describes what
 * this plugin reads and writes, not the ArchiMate specification.
 */
export const ARCHIMATE_GUIDE = `# ArchiMate in Structura

ArchiMate (The Open Group) models an enterprise architecture in layers. Its standard file format is
the **Model Exchange File Format**: XML in the namespace \`http://www.opengroup.org/xsd/archimate/3.0/\`,
which Archi and other tools import and export. Structura draws such a file as a diagram, writes a
diagram back as one, and offers the elements in its catalog (the *ArchiMate* family, a category per layer).

## Shape

\`\`\`xml
<?xml version="1.0" encoding="UTF-8"?>
<model xmlns="http://www.opengroup.org/xsd/archimate/3.0/"
       xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
       xsi:schemaLocation="http://www.opengroup.org/xsd/archimate/3.0/ http://www.opengroup.org/xsd/archimate/3.1/archimate3_Diagram.xsd"
       identifier="id-model">
  <name xml:lang="en">Orders</name>
  <elements>
    <element identifier="id-1" xsi:type="BusinessActor"><name xml:lang="en">Customer</name></element>
    <element identifier="id-2" xsi:type="BusinessService"><name xml:lang="en">Order handling</name></element>
    <element identifier="id-3" xsi:type="ApplicationComponent"><name xml:lang="en">Shop</name></element>
    <element identifier="id-4" xsi:type="Node"><name xml:lang="en">Cluster</name></element>
  </elements>
  <relationships>
    <relationship identifier="id-r1" source="id-1" target="id-2" xsi:type="Serving"/>
    <relationship identifier="id-r2" source="id-3" target="id-2" xsi:type="Realization"/>
    <relationship identifier="id-r3" source="id-4" target="id-3" xsi:type="Serving"/>
  </relationships>
</model>
\`\`\`

## What is read

- **Elements** (\`<element xsi:type="…">\`), by layer:
  - Strategy: Resource, Capability, ValueStream, CourseOfAction.
  - Business: BusinessActor, BusinessRole, BusinessCollaboration, BusinessInterface, BusinessProcess,
    BusinessFunction, BusinessInteraction, BusinessEvent, BusinessService, BusinessObject, Contract,
    Representation, Product.
  - Application: ApplicationComponent, ApplicationCollaboration, ApplicationInterface,
    ApplicationFunction, ApplicationInteraction, ApplicationProcess, ApplicationEvent,
    ApplicationService, DataObject.
  - Technology: Node, Device, SystemSoftware, TechnologyCollaboration, TechnologyInterface, Path,
    CommunicationNetwork, TechnologyFunction, TechnologyProcess, TechnologyInteraction,
    TechnologyEvent, TechnologyService, Artifact.
  - Physical: Equipment, Facility, DistributionNetwork, Material.
  - Motivation: Stakeholder, Driver, Assessment, Goal, Outcome, Principle, Requirement, Constraint,
    Meaning, Value.
  - Implementation and migration: WorkPackage, Deliverable, ImplementationEvent, Plateau, Gap.
  - Other: Location, Grouping.
  The \`<name>\` is the label and \`<documentation>\` the description. An unknown type, and a Junction,
  are left out and reported.
- **Relationships** (\`<relationship source target xsi:type="…">\`): Composition, Aggregation, Assignment,
  Realization, Serving, Access, Influence, Triggering, Flow, Specialization, Association. The name is
  the connection's label and the type its technology. A relationship whose end is not a drawn element
  is left out and reported.
- **Views**: when the model has \`<views>\`, the first view is drawn (its elements and the relationships
  its connections show); without views, every element and relationship. Positions are not read: Structura
  arranges what it draws.

## What is not checked

The text is checked for well-formed XML, a \`model\` root, identifiers and the types above. It is **not**
validated against the XSD, and the ArchiMate relationship rules (which relationships are allowed between
which element types) are not enforced.

## Writing it back

A diagram is exported as one model: each element (a component of the ArchiMate family keeps its type;
a person becomes a BusinessActor, a table a DataObject, a panel a Grouping, anything else an
ApplicationComponent), each connection as a relationship (its technology names the type, else
Association) and one view with the positions. Elements are placed in a layer by their type, so choose
the element from the layer it belongs to.

## Tips

- Give every element and relationship a unique \`identifier\` (an XML name such as \`id-12\`).
- Prefer several focused views over one large model: one model per concern, a layer or a viewpoint each.
`;
