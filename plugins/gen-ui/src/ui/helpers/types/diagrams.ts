/**
 * @description One node in the SVG diagram engine
 * @typedef {Object} GenuiDiagramNode
 * @property {string} id Node id used by edges.
 * @property {string} label Node label.
 * @property {string} [sub] Secondary label.
 * @property {string} [description] Longer description.
 * @property {"focal"|"backend"|"store"|"external"|"input"|"optional"|"security"} [type]
 * Visual category.
 * @property {number} [x] Explicit x position.
 * @property {number} [y] Explicit y position.
 * @property {number} [w] Explicit width.
 * @property {number} [h] Explicit height.
 * @property {string} [tag] Corner tag text.
 * @memberOf module:gen-ui
 */
export interface GenuiDiagramNode {
  id: string;
  label: string;
  sub?: string;
  description?: string;
  type?:
    | "focal"
    | "backend"
    | "store"
    | "external"
    | "input"
    | "optional"
    | "security";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  tag?: string;
}

/**
 * @description A directed edge between two diagram nodes
 * @typedef {Object} GenuiDiagramEdge
 * @property {string} from Source node id.
 * @property {string} to Target node id.
 * @property {string} [label] Edge label.
 * @property {"solid"|"dashed"|"accent"|"link"} [kind] Edge style.
 * @property {"auto"|"orthogonal"|"straight"} [route] Routing strategy.
 * @memberOf module:gen-ui
 */
export interface GenuiDiagramEdge {
  from: string;
  to: string;
  label?: string;
  kind?: "solid" | "dashed" | "accent" | "link";
  route?: "auto" | "orthogonal" | "straight";
}

/**
 * @description Color overrides for a diagram
 * @typedef {Object} GenuiDiagramTheme
 * @property {string} [paper] Surface color.
 * @property {string} [paper-2] Alternate surface color.
 * @property {string} [ink] Foreground color.
 * @property {string} [muted] Muted text color.
 * @property {string} [soft] Soft fill color.
 * @property {string} [rule] Rule/line color.
 * @property {string} [accent] Accent color.
 * @property {string} [accent-tint] Accent tint color.
 * @property {string} [link] Link color.
 * @memberOf module:gen-ui
 */
export interface GenuiDiagramTheme {
  paper?: string;
  "paper-2"?: string;
  ink?: string;
  muted?: string;
  soft?: string;
  rule?: string;
  accent?: string;
  "accent-tint"?: string;
  link?: string;
}

/**
 * @description A labeled region drawn behind diagram nodes
 * @typedef {Object} GenuiDiagramZone
 * @property {string} label Zone label.
 * @property {number} [x] Zone x position.
 * @property {number} [y] Zone y position.
 * @property {number} [w] Zone width.
 * @property {number} [h] Zone height.
 * @memberOf module:gen-ui
 */
export interface GenuiDiagramZone {
  label: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

/**
 * @description SVG architecture diagram
 * @typedef {Object} GenuiDiagram
 * @property {"diagram"} type Discriminator.
 * @property {string} [id] Diagram id.
 * @property {string} [kind] Diagram kind label; omission is allowed.
 * @property {"light"|"dark"|"editorial"} [variant] Visual variant.
 * @property {string} [title] Diagram title.
 * @property {GenuiDiagramNode[]} nodes Diagram nodes.
 * @property {GenuiDiagramEdge[]} [edges] Diagram edges.
 * @property {GenuiDiagramZone[]} [zones] Background zones.
 * @property {GenuiDiagramTheme} [theme] Color overrides.
 * @memberOf module:gen-ui
 */
export interface GenuiDiagram {
  type: "diagram";
  id?: string;
  kind?: string;
  variant?: "light" | "dark" | "editorial";
  title?: string;
  nodes: GenuiDiagramNode[];
  edges?: GenuiDiagramEdge[];
  zones?: GenuiDiagramZone[];
  theme?: GenuiDiagramTheme;
}

/**
 * @description Primitive shape in a 3D scene
 * @typedef {Object} GenuiMesh
 * @property {"box"|"sphere"|"cone"|"cylinder"|"torus"} shape Mesh shape.
 * @property {string} [color] Mesh color.
 * @property {Array<number>} [position] Position.
 * @property {Array<number>} [rotation] Rotation.
 * @property {number|Array<number>} [scale] Uniform or per-axis scale.
 * @property {number|Array<number>} [size] Uniform or per-axis size.
 * @memberOf module:gen-ui
 */
export interface GenuiMesh {
  shape: "box" | "sphere" | "cone" | "cylinder" | "torus";
  color?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  size?: number | [number, number, number];
}

/**
 * @description 3D scene rendered by the lazy Three.js engine
 * @typedef {Object} GenuiScene3D
 * @property {"scene3d"} type Discriminator.
 * @property {string} [title] Scene title.
 * @property {GenuiMesh[]} meshes Scene meshes.
 * @property {number} [ambient] Ambient light intensity.
 * @property {string} [background] Background color.
 * @memberOf module:gen-ui
 */
export interface GenuiScene3D {
  type: "scene3d";
  title?: string;
  meshes: GenuiMesh[];
  ambient?: number;
  background?: string;
}

/**
 * @description Mermaid diagram rendered by the lazy Mermaid engine
 * @typedef {Object} GenuiMermaid
 * @property {"mermaid"} type Discriminator.
 * @property {string} code Mermaid source; the first token must be an allowlisted
 * diagram kind.
 * @memberOf module:gen-ui
 */
export interface GenuiMermaid {
  type: "mermaid";
  code: string;
}

/**
 * @description Inline sanitized SVG
 * @typedef {Object} GenuiSvg
 * @property {"svg"} type Discriminator.
 * @property {string} code SVG markup; sanitized before rendering.
 * @property {string} [title] Accessible title.
 * @property {number} [height] Maximum render height in pixels.
 * @memberOf module:gen-ui
 */
export interface GenuiSvg {
  type: "svg";
  code: string;
  title?: string;
  height?: number;
}

/**
 * @description A freeform, self-contained HTML fragment in its own browsing context
 * @summary The fragment is rendered only inside a sandboxed `srcdoc` iframe with
 * a strict no-network CSP; it never touches the host DOM and cannot read host
 * state. Input is bounded by {@link GENUI_LIMITS.maxCode} and rejected when
 * blank or oversized.
 * @typedef {Object} GenuiVisual
 * @property {"visual"} type Discriminator.
 * @property {string} html Self-contained HTML; rendered in an isolated document.
 * @property {string} [title] Optional accessible heading.
 * @memberOf module:gen-ui
 */
export interface GenuiVisual {
  type: "visual";
  html: string;
  title?: string;
}

/**
 * @description A location on a map node
 * @typedef {Object} GenuiMapLocation
 * @property {string} id Location id.
 * @property {string} label Location label.
 * @property {Array<number>} coordinates `[longitude, latitude]`.
 * @property {string} [description] Location description.
 * @memberOf module:gen-ui
 */
export interface GenuiMapLocation {
  id: string;
  label: string;
  coordinates: [number, number];
  description?: string;
}

/**
 * @description A polyline route on a map node
 * @typedef {Object} GenuiMapRoute
 * @property {string} id Route id.
 * @property {string} label Route label.
 * @property {Array<Array<number>>} coordinates Route points.
 * @memberOf module:gen-ui
 */
export interface GenuiMapRoute {
  id: string;
  label: string;
  coordinates: [number, number][];
}

/**
 * @description Offline coordinate map rendered without external requests
 * @typedef {Object} GenuiMap
 * @property {"map"} type Discriminator.
 * @property {string} [title] Map title.
 * @property {string} [id] Field id holding the selection.
 * @property {GenuiMapLocation[]} locations Map locations.
 * @property {GenuiMapRoute[]} [routes] Map routes.
 * @property {string} [selected] Initially selected location id.
 * @property {Array<number>} [center] Initial center coordinates.
 * @property {number} [zoom] Initial zoom level.
 * @property {number} [height] Render height in pixels.
 * @memberOf module:gen-ui
 */
export interface GenuiMap {
  type: "map";
  title?: string;
  id?: string;
  locations: GenuiMapLocation[];
  routes?: GenuiMapRoute[];
  selected?: string;
  center?: [number, number];
  zoom?: number;
  height?: number;
}
