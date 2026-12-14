export type ResponseSchema = {
  $ref?: string
  oneOf?: ResponseSchema[]
  type?: 'object' | 'array' | 'integer' | 'string' | 'boolean' | 'null'
  format?: 'int64' | 'date-time' | 'uri' | 'uuid' | 'date'
  pattern?: string
  enum?: string[]
  const?: string | boolean | number
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
  items?: ResponseSchema
  properties?: Record<string, ResponseSchema>
  required?: string[]
  additionalProperties?: boolean
}

const maxInt64 = 9223372036854775807n

export function matchesResponse(value: unknown, schema: ResponseSchema, schemas: Record<string, ResponseSchema>): boolean {
  if (schema.$ref) return matchesResponse(value, schemas[schema.$ref], schemas)
  if (schema.oneOf) return schema.oneOf.filter(branch => matchesResponse(value, branch, schemas)).length === 1
  if (schema.const !== undefined && value !== schema.const) return false

  switch (schema.type) {
    case 'null':
      return value === null
    case 'boolean':
      return typeof value === 'boolean'
    case 'integer':
      if (schema.format === 'int64' && typeof value === 'bigint') {
        return value >= (schema.minimum ?? 1) && value <= maxInt64
      }
      return typeof value === 'number' && Number.isSafeInteger(value) &&
        value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity)
    case 'string':
      if (typeof value !== 'string' || (schema.enum && !schema.enum.includes(value))) return false
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) return false
      if (schema.format === 'date-time') {
        return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) &&
          Number.isFinite(Date.parse(value))
      }
      return schema.format !== 'uri' || URL.canParse(value)
    case 'array': {
      const { items } = schema
      return items !== undefined && Array.isArray(value) &&
        value.length >= (schema.minItems ?? 0) && value.length <= (schema.maxItems ?? Infinity) &&
        value.every(item => matchesResponse(item, items, schemas))
    }
    case 'object':
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
      return (schema.required ?? []).every(key => Object.hasOwn(value, key)) &&
        Object.entries(value).every(([key, item]) => {
          if (!schema.properties || !Object.hasOwn(schema.properties, key)) return schema.additionalProperties === true
          return matchesResponse(item, schema.properties[key], schemas)
        })
    default:
      return false
  }
}
