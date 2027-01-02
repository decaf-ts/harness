/**
 * @description Paragraph text with semantic size and tone
 * @typedef {Object} GenuiText
 * @property {"text"} type Discriminator.
 * @property {"display"|"h1"|"h2"|"h3"|"body"|"muted"|"caption"} [size] Visual size.
 * @property {string} content The text content.
 * @property {boolean} [center] Center-align the text.
 * @property {"danger"|"success"|"warning"|"info"|"muted"} [tone] Semantic color.
 * @property {boolean} [mono] Render in a monospace face.
 * @property {"left"|"center"|"right"} [align] Text alignment.
 * @memberOf module:gen-ui
 */
export interface GenuiText {
  type: "text";
  size?: "display" | "h1" | "h2" | "h3" | "body" | "muted" | "caption";
  content: string;
  center?: boolean;
  tone?: "danger" | "success" | "warning" | "info" | "muted";
  mono?: boolean;
  align?: "left" | "center" | "right";
}

/**
 * @description One label/value row on an entity card
 * @typedef {Object} GenuiEntityMetadata
 * @property {string} label Metadata label.
 * @property {string} value Metadata value.
 * @memberOf module:gen-ui
 */
export interface GenuiEntityMetadata {
  label: string;
  value: string;
}

/**
 * @description One action button on an entity card
 * @typedef {Object} GenuiEntityAction
 * @property {string} label Button label.
 * @property {string} action Action name emitted on click.
 * @property {"primary"|"danger"|"success"|"ghost"} [tone] Button tone.
 * @memberOf module:gen-ui
 */
export interface GenuiEntityAction {
  label: string;
  action: string;
  tone?: "primary" | "danger" | "success" | "ghost";
}

/**
 * @description Rich entity card with media, metadata, and actions
 * @typedef {Object} GenuiEntityCard
 * @property {"entity-card"} type Discriminator.
 * @property {string} name Entity name.
 * @property {string} [image] Image URL (validated with `safeMediaSrc`).
 * @property {string} [imageAlt] Image alt text.
 * @property {string} [description] Short description.
 * @property {GenuiEntityMetadata[]} [metadata] Label/value rows.
 * @property {string} [href] Optional link (validated with `safeHref`).
 * @property {string} [sourceLabel] Label for the source link.
 * @property {GenuiEntityAction[]} [actions] Action buttons.
 * @memberOf module:gen-ui
 */
export interface GenuiEntityCard {
  type: "entity-card";
  name: string;
  image?: string;
  imageAlt?: string;
  description?: string;
  metadata?: GenuiEntityMetadata[];
  href?: string;
  sourceLabel?: string;
  actions?: GenuiEntityAction[];
}

/**
 * @description Inline popover with trigger text and content
 * @typedef {Object} GenuiPopover
 * @property {"popover"} type Discriminator.
 * @property {string} label Trigger text.
 * @property {string} content Popover content.
 * @property {"click"|"hover"} [trigger] Open trigger.
 * @property {string} [placement] Preferred placement side/alignment.
 * @memberOf module:gen-ui
 */
export interface GenuiPopover {
  type: "popover";
  label: string;
  content: string;
  trigger?: "click" | "hover";
  placement?:
    | "top"
    | "top-start"
    | "top-end"
    | "right"
    | "right-start"
    | "right-end"
    | "bottom"
    | "bottom-start"
    | "bottom-end"
    | "left"
    | "left-start"
    | "left-end";
}

/**
 * @description Hyperlink
 * @typedef {Object} GenuiLink
 * @property {"link"} type Discriminator.
 * @property {string} label Link text.
 * @property {string} [href] Destination, validated before use.
 * @memberOf module:gen-ui
 */
export interface GenuiLink {
  type: "link";
  label: string;
  href?: string;
}

/**
 * @description One item in an image group
 * @typedef {Object} GenuiImageGroupItem
 * @property {string} src Image source.
 * @property {string} [alt] Alt text.
 * @property {string} [caption] Caption text.
 * @memberOf module:gen-ui
 */
export interface GenuiImageGroupItem {
  src: string;
  alt?: string;
  caption?: string;
}

/**
 * @description Gallery of images
 * @typedef {Object} GenuiImageGroup
 * @property {"image-group"} type Discriminator.
 * @property {GenuiImageGroupItem[]} items Gallery items.
 * @property {string} [title] Gallery title.
 * @memberOf module:gen-ui
 */
export interface GenuiImageGroup {
  type: "image-group";
  items: GenuiImageGroupItem[];
  title?: string;
}

/**
 * @description Single image with optional caption
 * @typedef {Object} GenuiImage
 * @property {"image"} type Discriminator.
 * @property {string} src Image source, validated before use.
 * @property {string} [alt] Alt text.
 * @property {string} [caption] Caption text.
 * @memberOf module:gen-ui
 */
export interface GenuiImage {
  type: "image";
  src: string;
  alt?: string;
  caption?: string;
}

/**
 * @description Audio player
 * @typedef {Object} GenuiAudio
 * @property {"audio"} type Discriminator.
 * @property {string} src Media source, validated before use.
 * @property {string} [alt] Accessible label.
 * @property {boolean} [loop] Loop playback.
 * @memberOf module:gen-ui
 */
export interface GenuiAudio {
  type: "audio";
  src: string;
  alt?: string;
  loop?: boolean;
}

/**
 * @description Video player
 * @typedef {Object} GenuiVideo
 * @property {"video"} type Discriminator.
 * @property {string} src Media source, validated before use.
 * @property {string} [alt] Accessible label.
 * @property {string} [poster] Poster image source.
 * @property {boolean} [loop] Loop playback.
 * @property {boolean} [muted] Start muted.
 * @property {"16:9"|"4:3"|"1:1"|"9:16"} [aspectRatio] Display aspect ratio.
 * @memberOf module:gen-ui
 */
export interface GenuiVideo {
  type: "video";
  src: string;
  alt?: string;
  poster?: string;
  loop?: boolean;
  muted?: boolean;
  aspectRatio?: "16:9" | "4:3" | "1:1" | "9:16";
}

/**
 * @description Small status badge
 * @typedef {Object} GenuiBadge
 * @property {"badge"} type Discriminator.
 * @property {string} label Badge text.
 * @property {"success"|"warn"|"danger"|"accent"} [tone] Badge tone.
 * @property {string} [icon] Icon name.
 * @memberOf module:gen-ui
 */
export interface GenuiBadge {
  type: "badge";
  label: string;
  tone?: "success" | "warn" | "danger" | "accent";
  icon?: string;
}

/**
 * @description Hero headline with an optional metric and sparkline
 * @typedef {Object} GenuiHero
 * @property {"hero"} type Discriminator.
 * @property {string} title Headline.
 * @property {string} [subtitle] Supporting line.
 * @property {string} [value] Primary metric.
 * @property {string} [label] Metric label.
 * @property {string} [delta] Change indicator.
 * @property {number[]} [spark] Sparkline values.
 * @property {"accent"|"success"|"warning"|"danger"} [tone] Tone.
 * @memberOf module:gen-ui
 */
export interface GenuiHero {
  type: "hero";
  title: string;
  subtitle?: string;
  value?: string;
  label?: string;
  delta?: string;
  spark?: number[];
  tone?: "accent" | "success" | "warning" | "danger";
}

/**
 * @description Named icon, optionally in a tile
 * @typedef {Object} GenuiIcon
 * @property {"icon"} type Discriminator.
 * @property {string} name Icon name.
 * @property {string} [label] Accessible label.
 * @property {"default"|"muted"|"info"|"success"|"warning"|"danger"} [tone] Tone.
 * @property {number} [size] Size in pixels.
 * @property {boolean} [tile] Render on a tile background.
 * @memberOf module:gen-ui
 */
export interface GenuiIcon {
  type: "icon";
  name: string;
  label?: string;
  tone?: "default" | "muted" | "info" | "success" | "warning" | "danger";
  size?: number;
  tile?: boolean;
}

/**
 * @description Tonal callout box
 * @typedef {Object} GenuiCallout
 * @property {"callout"} type Discriminator.
 * @property {"info"|"success"|"warning"|"error"} [tone] Tone.
 * @property {string} [title] Callout title.
 * @property {string} content Callout body.
 * @memberOf module:gen-ui
 */
export interface GenuiCallout {
  type: "callout";
  tone?: "info" | "success" | "warning" | "error";
  title?: string;
  content: string;
}

/**
 * @description Code block with syntax language
 * @typedef {Object} GenuiCode
 * @property {"code"} type Discriminator.
 * @property {string} [lang] Language hint.
 * @property {string} code The code text.
 * @memberOf module:gen-ui
 */
export interface GenuiCode {
  type: "code";
  lang?: string;
  code: string;
}

/**
 * @description Copyable text with optional expand/collapse
 * @typedef {Object} GenuiCopy
 * @property {"copy"} type Discriminator.
 * @property {string} [label] Copy label.
 * @property {string} text The text to copy.
 * @property {boolean} [expandable] Offer expand/collapse.
 * @property {number} [previewLines] Lines shown when collapsed.
 * @memberOf module:gen-ui
 */
export interface GenuiCopy {
  type: "copy";
  label?: string;
  text: string;
  expandable?: boolean;
  previewLines?: number;
}

/**
 * @description Horizontal divider with an optional label
 * @typedef {Object} GenuiDivider
 * @property {"divider"} type Discriminator.
 * @property {string} [label] Optional divider label.
 * @memberOf module:gen-ui
 */
export interface GenuiDivider {
  type: "divider";
  label?: string;
}

/**
 * @description Initials avatar
 * @typedef {Object} GenuiAvatar
 * @property {"avatar"} type Discriminator.
 * @property {string} name Name used to derive initials.
 * @property {string} [color] Background color.
 * @memberOf module:gen-ui
 */
export interface GenuiAvatar {
  type: "avatar";
  name: string;
  color?: string;
}

/**
 * @description Flexible vertical space
 * @typedef {Object} GenuiSpacer
 * @property {"spacer"} type Discriminator.
 * @memberOf module:gen-ui
 */
export interface GenuiSpacer {
  type: "spacer";
}

/**
 * @description Directional arrow with an optional label
 * @typedef {Object} GenuiArrow
 * @property {"arrow"} type Discriminator.
 * @property {"down"|"right"} [dir] Arrow direction.
 * @property {number} [length] Arrow length in pixels.
 * @property {string} [label] Arrow label.
 * @memberOf module:gen-ui
 */
export interface GenuiArrow {
  type: "arrow";
  dir?: "down" | "right";
  length?: number;
  label?: string;
}
