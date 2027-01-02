import type { ComponentFieldKind, ComponentRecordSchema, ComponentSchema } from "../runtime/schema";
import { GENUI_LIMITS } from "../runtime/limits";
import { obj } from "../runtime/value-utils";

/* ---------------- schema field helpers ---------------- */

function fieldKindMatches(value: unknown, kind: ComponentFieldKind): boolean {
  switch (kind) {
    case 'string': return typeof value === 'string'
    case 'string-or-null': return value === null || typeof value === 'string'
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'boolean': return typeof value === 'boolean'
    case 'nodes': return Array.isArray(value)
    case 'array': return Array.isArray(value)
    case 'object': return obj(value) !== undefined
    case 'unknown': return true
  }
}

function fieldKindLabel(kind: ComponentFieldKind): string {
  switch (kind) {
    case 'string-or-null': return 'a string or null'
    case 'number': return 'a finite number'
    case 'boolean': return 'a boolean'
    case 'nodes': case 'array': return 'an array'
    case 'object': return 'an object'
    case 'unknown': return 'a value'
    default: return 'a string'
  }
}

/** Detect an existing field diagnostic using both canonical and legacy messages. */
function hasFieldError(errors: readonly string[], at: string, field: string): boolean {
  return errors.some(error =>
    error.startsWith(`${at}.${field} `) || error.includes(`'${field}'`) || error.includes(`requires ${field}`))
}

/** Validate present fields against the runtime schema without duplicating errors. */
export function validateSchemaFieldKinds(
  value: Record<string, unknown>,
  at: string,
  definition: ComponentSchema,
  errors: string[],
  excludedFields: readonly string[] = [],
): void {
  for (const [field, kind] of Object.entries(definition.fields)) {
    if (excludedFields.includes(field) || value[field] === undefined) continue
    if (!fieldKindMatches(value[field], kind) && !hasFieldError(errors, at, field)) {
      errors.push(`${at}.${field} must be ${fieldKindLabel(kind)}`)
    }
  }
  for (const [field, values] of Object.entries(definition.enums)) {
    if (excludedFields.includes(field) || value[field] === undefined || !fieldKindMatches(value[field], 'string')) continue
    if (!values.includes(value[field] as string) && !hasFieldError(errors, at, field)) {
      errors.push(`${at}.${field} must be one of ${values.join(', ')}`)
    }
  }
}

/** Validate one schema-declared nested record and all records below it. */
function validateRecordSchema(
  value: unknown,
  at: string,
  definition: ComponentRecordSchema,
  errors: string[],
): void {
  const holder = obj(value)
  if (holder === undefined) {
    errors.push(`${at} must be an object`)
    return
  }
  for (const field of definition.required) {
    const kind = definition.fields[field]
    if (holder[field] === undefined) {
      if (!hasFieldError(errors, at, field)) errors.push(`${at}: requires ${field}${kind === undefined ? '' : ` (${fieldKindLabel(kind)})`}`)
    } else if (kind !== undefined && !fieldKindMatches(holder[field], kind)) {
      if (!hasFieldError(errors, at, field)) errors.push(`${at}.${field} must be ${fieldKindLabel(kind)}`)
    }
  }
  for (const [field, kind] of Object.entries(definition.fields)) {
    if (holder[field] !== undefined && !fieldKindMatches(holder[field], kind)) {
      if (!hasFieldError(errors, at, field)) errors.push(`${at}.${field} must be ${fieldKindLabel(kind)}`)
    }
  }
  for (const [field, values] of Object.entries(definition.enums)) {
    if (holder[field] !== undefined && typeof holder[field] === 'string' && !values.includes(holder[field])) {
      if (!hasFieldError(errors, at, field)) errors.push(`${at}.${field} must be one of ${values.join(', ')}`)
    }
  }
  for (const [field, nested] of Object.entries(definition.nested)) {
    const nestedValue = holder[field]
    if (nestedValue === undefined) continue
    if (Array.isArray(nestedValue)) {
      nestedValue.forEach((item, index) => validateRecordSchema(item, `${at}.${field}[${index}]`, nested, errors))
    } else {
      validateRecordSchema(nestedValue, `${at}.${field}`, nested, errors)
    }
  }
}

/** Validate registry-declared nested records before repair can discard them. */
export function validateNestedRecordSchemas(
  value: Record<string, unknown>,
  at: string,
  definition: ComponentSchema,
  errors: string[],
): void {
  for (const [field, nested] of Object.entries(definition.nested)) {
    const nestedValue = value[field]
    if (nestedValue === undefined) continue
    if (Array.isArray(nestedValue)) {
      const records = value.type === 'image-group' && field === 'items'
        ? nestedValue.slice(0, GENUI_LIMITS.maxImageGroupItems)
        : value.type === 'entity-card' && field === 'metadata' ? nestedValue.slice(0, GENUI_LIMITS.maxEntityMetadata)
        : value.type === 'entity-card' && field === 'actions' ? nestedValue.slice(0, GENUI_LIMITS.maxEntityActions)
        : value.type === 'map' && field === 'locations' ? nestedValue.slice(0, GENUI_LIMITS.maxMapLocations)
        : value.type === 'map' && field === 'routes' ? nestedValue.slice(0, GENUI_LIMITS.maxMapRoutes)
        : field === 'computed' ? nestedValue.slice(0, GENUI_LIMITS.maxComputedFields) : nestedValue
      records.forEach((item, index) => validateRecordSchema(item, `${at}.${field}[${index}]`, nested, errors))
    } else {
      validateRecordSchema(nestedValue, `${at}.${field}`, nested, errors)
    }
  }
}

/**
 * Does this table state its columns implicitly, in a 2D `rows`/`data` body?
 * Repair turns the leading row into the header (see `deriveTableColumns`), so
 * validation must not report the missing `columns` that repair is about to
 * supply — while still reporting it for bodies repair cannot read (a scalar
 * `rows`, an empty array, a 1D list).
 */
export function hasDerivableTableColumns(value: Record<string, unknown>): boolean {
  const rows = value.rows !== undefined ? value.rows : value.data
  if (!Array.isArray(rows) || rows.length === 0) return false
  return Array.isArray(rows[0])
}

/** Validate the registry-declared presence and primitive shape of a native node. */
export function validateRegistryFields(
  value: Record<string, unknown>,
  at: string,
  definition: ComponentSchema,
  errors: string[],
): void {
  const type = String(value.type)
  const alreadyReported = (field: string): boolean => hasFieldError(errors, at, field)
  const derivableField = type === 'table' && hasDerivableTableColumns(value) ? 'columns' : null
  for (const field of definition.required) {
    const kind = definition.fields[field]
    if (kind === undefined || value[field] === undefined) {
      if (field !== derivableField && !alreadyReported(field)) errors.push(`${at}: type '${type}' requires ${field}${kind === undefined ? '' : ` (${fieldKindLabel(kind)})`}`)
      continue
    }
    if (!fieldKindMatches(value[field], kind) && !alreadyReported(field)) errors.push(`${at}.${field} must be ${fieldKindLabel(kind)}`)
  }
  validateSchemaFieldKinds(value, at, definition, errors, ['type'])
  for (const group of definition.oneOfRequired) {
    if (!group.some(field => value[field] !== undefined)
      && !errors.some(error => error.includes(`requires ${group.join(' or ')}`))) {
      errors.push(`${at}: type '${type}' requires one of ${group.join(' or ')}`)
    }
  }
  for (const rule of definition.conditionalRequired) {
    if (value[rule.when.field] !== rule.when.equals) continue
    for (const field of rule.required) {
      if (value[field] === undefined && !alreadyReported(field)) {
        errors.push(`${at}: type '${type}' requires ${field}${rule.message === undefined ? '' : ` (${rule.message})`}`)
      }
    }
  }
  validateNestedRecordSchemas(value, at, definition, errors)
}
