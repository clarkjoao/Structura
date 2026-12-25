export enum ServiceSource {
  Github = "github",
  Gitlab = "gitlab",
  Defectdojo = "defectdojo",
  Manual = "manual",
}

export enum EdgeStyle {
  Bezier = "bezier",
  Smoothstep = "smoothstep",
  Step = "step",
  Straight = "straight",
  /** Freely editable path drawn through user-positioned control points. */
  Editable = "editable",
  /** Editable orthogonal path (draw.io-style) with draggable right-angle segments. */
  EditableStep = "editable-step",
}

export enum StrokeStyle {
  Solid = "solid",
  Dashed = "dashed",
  Dotted = "dotted",
}

export enum EdgeMarker {
  None = "none",
  Arrow = "arrow",
  ArrowClosed = "arrowclosed",
}

export enum PanelKind {
  Default = "default",
  AvailabilityZone = "availability-zone",
  EksCluster = "eks-cluster",
  EcsCluster = "ecs-cluster",
  AutoScalingGroup = "auto-scaling-group",
  Vpc = "vpc",
  PublicSubnet = "public-subnet",
  PrivateSubnet = "private-subnet",
  AwsAccount = "aws-account",
  ControlPlane = "control-plane",
  ServiceMesh = "service-mesh",
  Swimlane = "swimlane",
}

export enum ExternalLinkType {
  Confluence = "confluence",
  Github = "github",
  Jira = "jira",
  Generic = "generic",
}

export enum FileSystemEntryKind {
  File = "file",
  Directory = "directory",
}
