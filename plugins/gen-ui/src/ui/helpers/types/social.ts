/**
 * @description Feed layout used by a {@link GenuiLinkedInPost} preview
 * @summary Selects the desktop or mobile fold budget. Mirrors the server-side
 * guard enum.
 * @typedef {("desktop"|"mobile")} GenuiLinkedInDevice
 * @memberOf module:gen-ui
 */
export type GenuiLinkedInDevice = "desktop" | "mobile";

/**
 * @description Author shown in an `x-post` or `linkedin-post` preview
 * @typedef {Object} GenuiSocialAuthor
 * @property {string} name Display name; also seeds the fallback avatar colour
 * and initials.
 * @property {string} [handle] Account handle, with or without a leading `@`.
 * @property {string} [headline] Secondary line (LinkedIn headline).
 * @property {string} [avatar] Image URL; the renderer sanitizes it before use.
 * @property {boolean} [verified] Show a verified badge.
 * @memberOf module:gen-ui
 */
export interface GenuiSocialAuthor {
  name: string;
  handle?: string;
  headline?: string;
  avatar?: string;
  verified?: boolean;
}

/**
 * @description A quoted post embedded in an {@link GenuiXPostItem}
 * @typedef {Object} GenuiXQuote
 * @property {string} text Quoted body text.
 * @property {string} [name] Quoted author display name.
 * @property {string} [handle] Quoted author handle, with or without `@`.
 * @memberOf module:gen-ui
 */
export interface GenuiXQuote {
  text: string;
  name?: string;
  handle?: string;
}

/**
 * @description One post inside an X thread
 * @typedef {Object} GenuiXPostItem
 * @property {string} text Post body, counted with twitter-text weighting.
 * @property {string[]} [images] Image URLs, capped by
 * {@link GENUI_LIMITS.maxSocialImages}.
 * @property {GenuiXQuote} [quote] Optional quoted post.
 * @memberOf module:gen-ui
 */
export interface GenuiXPostItem {
  text: string;
  images?: string[];
  quote?: GenuiXQuote;
}

/**
 * @description An `x-post` node: a single post or a numbered thread
 * @typedef {Object} GenuiXPost
 * @property {"x-post"} type Discriminator.
 * @property {GenuiSocialAuthor} author Post author.
 * @property {GenuiXPostItem[]} posts Thread entries, capped by
 * {@link GENUI_LIMITS.maxXThreadPosts}.
 * @property {string} [timestamp] Display timestamp.
 * @property {number} [limit] Weighted-character budget; defaults to
 * {@link X_POST_LIMIT} and is used for Premium long posts.
 * @memberOf module:gen-ui
 */
export interface GenuiXPost {
  type: "x-post";
  author: GenuiSocialAuthor;
  posts: GenuiXPostItem[];
  timestamp?: string;
  limit?: number;
}

/**
 * @description A `linkedin-post` node with an estimated "see more" fold
 * @typedef {Object} GenuiLinkedInPost
 * @property {"linkedin-post"} type Discriminator.
 * @property {GenuiSocialAuthor} author Post author.
 * @property {string} text Post body, capped by
 * {@link GENUI_LIMITS.maxLinkedInText}.
 * @property {string[]} [images] Image URLs, capped by
 * {@link GENUI_LIMITS.maxSocialImages}.
 * @property {GenuiLinkedInDevice} [device] Initial feed layout; the preview
 * can still toggle it at runtime.
 * @property {string} [timestamp] Display timestamp.
 * @memberOf module:gen-ui
 */
export interface GenuiLinkedInPost {
  type: "linkedin-post";
  author: GenuiSocialAuthor;
  text: string;
  images?: string[];
  device?: GenuiLinkedInDevice;
  timestamp?: string;
}
