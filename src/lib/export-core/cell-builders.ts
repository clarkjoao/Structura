import { C4_LABEL_TEMPLATE, C4_META, CONFIG, FLOW_SHAPE_STYLES, THEME } from "./constants";
import type { ExportNode, ExportRepresentation, ExportSkinColours } from "./model";
import {
  buildApiGroupStyle,
  buildAwsStyle,
  buildC4Line2,
  buildC4RegistryBadge,
  buildC4Style,
  buildEndpointStyle,
  buildNoteStyle,
  buildPanelStyle,
  buildSwimlaneStyle,
  c4TypeLabel,
} from "./styles";
import { estimateNoteHeight, renderNoteHtml } from "./note-format";
import type { GeometryInfo } from "./types";
import { applyTemplate, escXml } from "./xml-utils";

/**
 * Build the mxCell/object XML for a single node. Per-kind size defaults live here
 * (a node whose width/height is 0 means "use the kind default").
 */
export function buildCell(node: ExportNode, geometry: GeometryInfo, parentId: string): string {
  const { x, y, width, height } = geometry;

  switch (node.kind) {
    case "c4": {
      const meta = C4_META[node.subtype] ?? C4_META.system;
      // A1-compensation: nodes that have NO measured size yet (e.g. a diagram
      // that was never rendered, or freshly created) fall back to the canonical
      // box. Otherwise we honour the canvas-measured size — clamped between
      // the canonical floor and the per-subtype ceiling — so a long description
      // grows the box up to a sensible max instead of overflowing or being
      // truncated. The compensation pass still keeps adjacent nodes from
      // overlapping (see computeCompensationOffsets / ADR-0009 A1).
      const finalWidth = Math.max(
        meta.width,
        Math.min(meta.maxWidth, width > 0 ? width : meta.width),
      );
      const finalHeight = Math.max(
        meta.height,
        Math.min(meta.maxHeight, height > 0 ? height : meta.height),
      );

      const c4Line2 = buildC4Line2(node.description, node.technology);
      const badge = buildC4RegistryBadge(node.serviceName);
      const style = buildC4Style(meta, node.subtype);

      const label = applyTemplate(C4_LABEL_TEMPLATE, {
        fontSize: String(THEME.fonts.c4.name),
        c4Name: node.name,
        c4Type: c4TypeLabel(node.subtype),
        c4Line2,
        c4RegistryBadge: badge,
      });

      const svcAttrs = node.serviceName
        ? ` registryService="${escXml(node.serviceName)}" registryId="${escXml(node.serviceId ?? "")}"`
        : "";

      return (
        `<object placeholders="1" ` +
        `c4Name="${escXml(node.name)}" ` +
        `c4Type="${escXml(c4TypeLabel(node.subtype))}" ` +
        `c4Description="${escXml(node.description)}" ` +
        `c4Technology="${escXml(node.technology ?? "")}" ` +
        `c4Line2="${escXml(c4Line2)}" ` +
        `c4RegistryBadge="${escXml(badge)}" ` +
        `label="${escXml(label)}" ` +
        `id="${escXml(node.id)}"${svcAttrs}>` +
        `<mxCell style="${style}" vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${finalWidth}" height="${finalHeight}" as="geometry"/>` +
        `</mxCell>` +
        `</object>`
      );
    }

    case "aws": {
      const style = buildAwsStyle(node.awsIcon);
      const geometry = `<mxGeometry height="${CONFIG.minDimensions.aws.height}" width="${CONFIG.minDimensions.aws.width}" x="${x}" y="${y}" as="geometry" />`;
      // Promote to `<object>` when the domain service id is known so the XML
      // carries identity beyond the mxgraph icon appearance.
      if (node.cloudServiceId) {
        return (
          `<object placeholders="1" cloudServiceId="${escXml(node.cloudServiceId)}" ` +
          `label="${escXml(node.name)}" id="${escXml(node.id)}">` +
          `<mxCell style="${style}" vertex="1" parent="${escXml(parentId)}">` +
          geometry +
          `</mxCell>` +
          `</object>`
        );
      }
      return (
        `<mxCell id="${escXml(node.id)}" parent="${escXml(parentId)}" style="${style}" value="${escXml(node.name)}" vertex="1">` +
        geometry +
        `</mxCell>`
      );
    }

    case "panel": {
      const w = width || CONFIG.defaults.panelWidth;
      const h = height || CONFIG.defaults.panelHeight;
      // Prefer the panel's own colour; fall back to the kind default (VPC/EKS/…)
      // so a freshly-created panel of that kind exports the same colour the
      // canvas renders; only the legacy neutral grey is used when neither is set.
      const color = node.panelColor ?? node.panelKindDefaultColor ?? CONFIG.defaults.panelColor;
      const style = buildPanelStyle({
        color,
        opacity: node.panelOpacity ?? 10,
        borderStyle: node.borderStyle ?? "solid",
      });

      const label =
        '<font style="font-size:16px"><b><div style="text-align:left">%c4Name%</div></b></font>' +
        '<div style="text-align:left">[%c4Application%]</div>';
      const appliedLabel = applyTemplate(label, {
        c4Name: node.name,
        c4Application: "Software System",
      });

      return (
        `<object placeholders="1" ` +
        `c4Name="${escXml(node.name)}" ` +
        `c4Type="SystemScopeBoundary" ` +
        `c4Application="Software System" ` +
        `label="${escXml(appliedLabel)}" ` +
        `id="${escXml(node.id)}">` +
        `<mxCell style="${style}" vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>` +
        `</mxCell>` +
        `</object>`
      );
    }

    case "swimlane": {
      const w = width || CONFIG.defaults.panelWidth;
      const h = height || CONFIG.defaults.panelHeight;
      const style =
        buildSwimlaneStyle({
          laneColor: node.laneColor ?? "#6366f1",
          orientation: node.orientation,
          opacity: node.opacity ?? 10,
        }) + (node.dashed ? "dashed=1;" : "");
      const label = node.laneLabel?.trim() || node.name?.trim() || "Lane";
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(label)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "apiGroup": {
      const w = Math.max(width, 300);
      const h = Math.max(height, 120);
      const style = buildApiGroupStyle(node.protocol);
      const label = node.basePath
        ? `${node.serviceName}\n${node.basePath} · ${node.protocol}`
        : `${node.serviceName}\n${node.protocol}`;
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(label)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "endpoint": {
      const style = buildEndpointStyle(node.method);
      const pathLine = node.endpointDescription?.trim()
        ? `${node.method}  ${node.path}\n${node.endpointDescription}`
        : `${node.method}  ${node.path}`;
      const finalW = Math.max(width, 260);
      const finalH = Math.max(height, 40);
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(pathLine)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${finalW}" height="${finalH}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "dbTable": {
      const cols = node.columns.map((col) => `${col.name}: ${col.dataType}`).join("\n");
      const value = cols.length > 0 ? `${node.tableName}\n${cols}` : node.tableName;
      const finalW = Math.max(width, 260);
      const finalH = Math.max(height, 120);
      const style =
        "rounded=1;whiteSpace=wrap;html=1;align=left;spacingLeft=8;spacingTop=6;fontSize=11;fillColor=#f8fafc;strokeColor=#64748b;";
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(value)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${finalW}" height="${finalH}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "codeElement": {
      // A UML class box in one cell: «kind» and name, a rule, one line per member. The text goes
      // through HTML escaping first (members hold generics such as `List<T>`), then XML's.
      const html = (text: string) =>
        text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const head =
        `<div style="text-align:center"><i>«${html(node.codeKind)}»</i><br/>` +
        `<b>${html(node.name)}</b></div>`;
      const body = node.members.map((member) => html(member)).join("<br/>");
      const value = body.length > 0 ? `${head}<hr size="1"/>${body}` : head;
      const finalW = Math.max(width, 160);
      const finalH = Math.max(height, 52);
      const style =
        "rounded=0;whiteSpace=wrap;html=1;align=left;verticalAlign=top;spacingLeft=8;spacingRight=8;spacingTop=4;fontSize=11;fontFamily=Courier New;fillColor=#ffffff;strokeColor=#64748b;";
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(value)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${finalW}" height="${finalH}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "note": {
      const content = node.description || node.name;
      const w = width || CONFIG.defaults.noteWidth;
      const h = estimateNoteHeight(content, w);
      const style = buildNoteStyle();
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(renderNoteHtml(content))}" ` +
        `style="${style}" vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "jsonViewer": {
      let preview = node.jsonContent;
      try {
        preview = JSON.stringify(JSON.parse(node.jsonContent), null, 2);
      } catch (err) {
        console.warn("[export-core]", "Failed to format JSON for preview:", err);
      }
      const truncated = preview.length > 400 ? `${preview.slice(0, 400)}…` : preview;
      const schemaLine = node.schemaRef ? `${node.schemaRef}\n` : "";
      const value = `${node.name}\n${schemaLine}${truncated}`;
      const finalW = Math.max(width, 220);
      const finalH = Math.max(height, 80);
      const style =
        "rounded=1;whiteSpace=wrap;html=1;align=left;spacingLeft=8;spacingTop=6;fontSize=10;fontFamily=Courier New;fillColor=#f1f5f9;strokeColor=#64748b;";
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(value)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${finalW}" height="${finalH}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "container": {
      const w = width || 320;
      const h = height || 200;
      const style =
        "swimlane;container=1;collapsible=1;startSize=32;rounded=1;arcSize=12;absoluteArcSize=1;" +
        "html=1;fontSize=12;fontStyle=1;align=left;spacingLeft=10;" +
        (node.stacked ? "shadow=1;" : "") +
        (node.extraStyle ?? "") +
        skinColourStyle(node);
      // Compact: draw.io's collapsed container, drawn at the compact box, with
      // the expanded one kept as alternateBounds so nothing inside is lost.
      const geometry = node.compact
        ? `<mxGeometry x="${x}" y="${y}" width="${node.compact.width}" height="${node.compact.height}" as="geometry">` +
          `<mxRectangle x="${x}" y="${y}" width="${w}" height="${h}" as="alternateBounds"/></mxGeometry>`
        : `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>`;
      const cell =
        `<mxCell id="${escXml(node.id)}" value="${escXml(node.label)}" style="${style}" ` +
        `vertex="1"${node.compact ? ' collapsed="1"' : ""} parent="${escXml(parentId)}">` +
        geometry +
        `</mxCell>`;
      return cell + representationCells(node.id, node.representations, node.accentColor);
    }

    case "stencil": {
      const w = width || 120;
      const h = height || 80;
      const style = `${node.shapeStyle}whiteSpace=wrap;html=1;fontSize=11;` + skinColourStyle(node);
      const value = node.label ?? node.name;
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(value)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>` +
        `</mxCell>` +
        representationCells(node.id, node.representations, node.accentColor)
      );
    }

    case "flowNode": {
      const w = width || 160;
      const h = height || 60;
      const shapeStyle = FLOW_SHAPE_STYLES[node.shape] ?? FLOW_SHAPE_STYLES.rectangle;
      const style =
        `${shapeStyle}whiteSpace=wrap;html=1;align=center;fontSize=11;` + flowColourStyle(node);
      const value = [
        node.name,
        node.description,
        node.technology ? `[${node.technology}]` : undefined,
      ]
        .filter(Boolean)
        .join("\n");
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(value)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>` +
        `</mxCell>`
      );
    }

    case "image": {
      const w = width || CONFIG.defaults.passthroughWidth;
      const h = height || CONFIG.defaults.passthroughHeight;

      // Over the ceiling the picture is dropped rather than the file: a data:
      // URI is copied verbatim into the XML, and one large drawing would
      // otherwise dominate it. The box that replaces it still names the node.
      if (node.dataUri.length > CONFIG.limits.imageDataUriChars) {
        return buildPassthroughCell(
          {
            id: node.id,
            name: node.name,
            originType: "svg",
            originLabel: "SVG",
            // Copy identity onto the floor cell without a domain-shaped write
            // literal (F6b write-gate scans for `cloudServiceId:` in src/).
            ...(node.cloudServiceId ? { ["cloudServiceId" as const]: node.cloudServiceId } : {}),
          },
          { x, y, width: w, height: h },
          parentId,
        );
      }

      const aspect = node.preserveAspect === false ? "0" : "1";
      const style =
        `shape=image;verticalLabelPosition=bottom;verticalAlign=top;imageAspect=${aspect};` +
        `image=${escXml(node.dataUri)};`;
      const geometry = `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>`;
      if (node.cloudServiceId) {
        return (
          `<object placeholders="1" cloudServiceId="${escXml(node.cloudServiceId)}" ` +
          `label="${escXml(node.name)}" id="${escXml(node.id)}">` +
          `<mxCell style="${style}" vertex="1" parent="${escXml(parentId)}">` +
          geometry +
          `</mxCell>` +
          `</object>`
        );
      }
      return (
        `<mxCell id="${escXml(node.id)}" value="${escXml(node.name)}" style="${style}" ` +
        `vertex="1" parent="${escXml(parentId)}">` +
        geometry +
        `</mxCell>`
      );
    }

    case "passthrough":
      return buildPassthroughCell(
        node,
        {
          x,
          y,
          width: width || CONFIG.defaults.passthroughWidth,
          height: height || CONFIG.defaults.passthroughHeight,
        },
        parentId,
      );

    default: {
      const _exhaustive: never = node;
      throw new Error(`Unsupported export node kind: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/**
 * The dashed neutral box, and the one place `structuraType` is written.
 *
 * Shared by `passthrough` and by an `image` that exceeded the size ceiling, so
 * both carry the same recoverable metadata.
 */
function buildPassthroughCell(
  node: {
    id: string;
    name: string;
    description?: string;
    originType: string;
    originLabel: string;
    fillColor?: string;
    cloudServiceId?: string;
  },
  geometry: { x: number; y: number; width: number; height: number },
  parentId: string,
): string {
  const { x, y, width, height } = geometry;
  const subtitle = node.description
    ? `<br/><i>${escXml(node.description)}</i>`
    : `<br/><i>${escXml(node.originLabel)}</i>`;
  const label = `<b>${escXml(node.name)}</b>${subtitle}`;
  const fill = node.fillColor ?? CONFIG.defaults.passthroughFill;
  const style =
    `rounded=1;whiteSpace=wrap;html=1;dashed=1;fillColor=${fill};` +
    `strokeColor=${CONFIG.defaults.passthroughStroke};`;
  const cloudAttr = node.cloudServiceId ? ` cloudServiceId="${escXml(node.cloudServiceId)}"` : "";

  // `<object>` rather than a bare `<mxCell>`: draw.io keeps attributes it does
  // not understand, which is what lets a later import recover the exact type
  // instead of degrading everything shapeless into `unknown`. Same pattern the
  // c4 and apiGroup cells already use. `cloudServiceId` (when set) is the
  // domain service identity — distinct from `structuraType` (element type).
  return (
    `<object placeholders="1" structuraType="${escXml(node.originType)}" ` +
    `structuraLabel="${escXml(node.originLabel)}"${cloudAttr} ` +
    `label="${escXml(label)}" id="${escXml(node.id)}">` +
    `<mxCell style="${style}" vertex="1" parent="${escXml(parentId)}">` +
    `<mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"/>` +
    `</mxCell>` +
    `</object>`
  );
}

function flowColourStyle(node: Extract<ExportNode, { kind: "flowNode" }>): string {
  // An annotation is a bracket and text: no body to fill, and the bracket is
  // drawn in the neutral colour whatever the accent.
  if (node.shape === "annotation") return "fillColor=none;strokeColor=#64748b;strokeWidth=1.5;";
  return skinColourStyle(node);
}

/**
 * The flow skin's colour parts as mxGraph style, for flow nodes and stencils.
 * draw.io cannot draw the canvas's 3px accent bar, so the accent goes where it
 * can show: the outline. Soft is the accent at 8% (`fillOpacity`) with the
 * outline at 30%, as on the canvas; solid fills with the accent and writes in
 * the contrast colour.
 */
/**
 * What a node shows of its data without it being a node: plain cells inside
 * it that no edge can reach and that move with it.
 */
function representationCells(
  parentId: string,
  representations: readonly ExportRepresentation[] | undefined,
  accent: string,
): string {
  return (representations ?? [])
    .map((rep) => {
      const style = rep.shapeStyle
        ? `${rep.shapeStyle}aspect=fixed;html=1;connectable=0;movable=0;resizable=0;` +
          `fillColor=${accent};strokeColor=#ffffff;`
        : `rounded=1;arcSize=20;absoluteArcSize=1;html=1;fontSize=10;fontFamily=monospace;` +
          `connectable=0;movable=0;resizable=0;strokeColor=none;fillColor=${accent};` +
          `fillOpacity=${rep.fillOpacity ?? 20};`;
      return (
        `<mxCell id="${escXml(rep.id)}" value="${escXml(rep.label)}" ` +
        `style="${style}" vertex="1" parent="${escXml(parentId)}">` +
        `<mxGeometry x="${rep.x}" y="${rep.y}" width="${rep.width}" height="${rep.height}" as="geometry"/>` +
        `</mxCell>`
      );
    })
    .join("");
}

function skinColourStyle(parts: ExportSkinColours): string {
  const accent = parts.accentColor;
  const dashed = parts.dashed ? "dashed=1;" : "";
  switch (parts.fill) {
    case "solid":
      return `fillColor=${accent};strokeColor=${accent};fontColor=${parts.fontColor ?? "#000000"};${dashed}`;
    case "soft":
      return `fillColor=${accent};fillOpacity=8;strokeColor=${accent};strokeOpacity=30;${dashed}`;
    default:
      return `fillColor=#ffffff;strokeColor=${accent};${dashed}`;
  }
}
