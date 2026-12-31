/*
 * JSDoc type compatibility plugin for better-docs.
 *
 * Source comments may use TypeScript-only type syntax (`readonly T[]`, inline
 * object types, indexed access, `typeof`, tuples, intersections) that JSDoc's
 * catharsis parser rejects. Every such expression aborts the docs build even
 * though the surrounding documentation is valid. This plugin leaves valid JSDoc
 * types untouched and rewrites only the expressions catharsis cannot parse to
 * the nearest simple JSDoc type.
 */
const catharsis = require("catharsis");

/** Whether catharsis parses the type expression. */
function valid(type) {
  try {
    catharsis.parse(type, { jsdoc: true, useCache: false });
    return true;
  } catch {
    return false;
  }
}

/** Replaces balanced `{...}` object types with `Object` (iteratively, innermost first). */
function replaceObjects(type) {
  let out = "";
  let index = 0;
  while (index < type.length) {
    if (type[index] !== "{") {
      out += type[index];
      index += 1;
      continue;
    }
    let depth = 0;
    let close = index;
    for (; close < type.length; close += 1) {
      if (type[close] === "{") depth += 1;
      else if (type[close] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (close >= type.length) {
      out += type[index];
      index += 1;
      continue;
    }
    out += "Object";
    index = close + 1;
  }
  return out;
}

/** Replaces balanced generic arguments of the given wrapper names with one type. */
function replaceWrappers(type, names) {
  let out = type;
  for (const name of names) {
    const pattern = new RegExp(`\\b${name}\\s*<`, "g");
    let match;
    while ((match = pattern.exec(out))) {
      const start = match.index;
      const open = out.indexOf("<", start);
      let depth = 0;
      let close = open;
      for (; close < out.length; close += 1) {
        if (out[close] === "<") depth += 1;
        else if (out[close] === ">") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (close >= out.length) break;
      out = `${out.slice(0, start)}Object${out.slice(close + 1)}`;
      pattern.lastIndex = 0;
    }
  }
  return out;
}

/** Makes a single type expression parseable by catharsis. */
function simplify(type) {
  let value = type.trim();
  for (let attempt = 0; attempt < 8 && !valid(value); attempt += 1) {
    const next = value
      .replace(/\breadonly\s+/g, "")
      .replace(/\btypeof\s+[^|&,<>{}\[\]]+/g, "*")
      .replace(/\bkeyof\s+[^|&,<>{}\[\]]+/g, "*")
      .replace(/\b(?:import|require)\s*\([^)]*\)(?:\.[\w$]+)*/g, "Object")
      .replace(
        /\b[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\s*\[\s*["'][^"']*["']\s*\]/g,
        "Object"
      )
      .replace(/[^|&,<>{}\[\]]+?\[\s*["'][^"']*["']\s*\]/g, "Object");
    let simplified = replaceWrappers(next, ["ReturnType", "Parameters", "InstanceType"]);
    simplified = replaceObjects(simplified);
    simplified = simplified.replace(
      /(^|[|&,<(\s:])\[[^\]]*\]/g,
      "$1Array"
    );
    simplified = simplified.replace(/\s+&\s+/g, " | ");
    if (simplified === value) break;
    value = simplified;
  }
  return valid(value) ? value : "*";
}

/** Rewrites the type expressions of JSDoc tags in a source file. */
function sanitize(source) {
  return source.replace(/\/\*\*[\s\S]*?\*\//g, (comment) => {
    const tagPattern =
      /@(?:param|arg|argument|returns?|type|property|prop|typedef|template|throws?|exception|yields?|extends|implements|augments|enum|constant|const|member|var|callback)\s*\{/g;
    let result = "";
    let cursor = 0;
    let match;
    while ((match = tagPattern.exec(comment))) {
      const open = comment.indexOf("{", match.index);
      let depth = 0;
      let close = open;
      let quote = null;
      for (; close < comment.length; close += 1) {
        const char = comment[close];
        if (quote) {
          if (char === quote && comment[close - 1] !== "\\") quote = null;
          continue;
        }
        if (char === '"' || char === "'" || char === "`") {
          quote = char;
          continue;
        }
        if (char === "{") depth += 1;
        else if (char === "}") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (close >= comment.length) break;
      const rawType = comment.slice(open + 1, close);
      if (valid(rawType)) continue;
      const simplified = simplify(rawType);
      result += comment.slice(cursor, open + 1) + simplified;
      cursor = close;
    }
    return result + comment.slice(cursor);
  });
}

exports.handlers = {
  beforeParse(event) {
    if (!event.source || !event.source.includes("/**")) return;
    try {
      event.source = sanitize(event.source);
    } catch {
      // Documentation-only compatibility pass; a failure leaves the source as is.
    }
  },
};
