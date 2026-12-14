import { readFile, writeFile } from 'node:fs/promises'
import yaml from 'js-yaml'
import ts from 'typescript'

const allowed = {
  listPublicNotes: ['get', '/api/public/notes'],
  listTasks: ['get', '/api/tasks'],
  submitTask: ['post', '/api/tasks'],
  listNotes: ['get', '/api/notes'],
  createNote: ['post', '/api/notes'],
  updateNote: ['put', '/api/notes/{id}'],
  deleteNote: ['delete', '/api/notes/{id}'],
  setTaskCategory: ['put', '/api/tasks/{id}/category'],
  setNoteCategory: ['put', '/api/notes/{id}/category'],
  publishTask: ['put', '/api/tasks/{id}/publication'],
  publishNote: ['put', '/api/notes/{id}/publication'],
  unpublishTask: ['delete', '/api/tasks/{id}/publication'],
  unpublishNote: ['delete', '/api/notes/{id}/publication'],
  getWorkshop: ['get', '/api/workshop'],
  getWorkshopThread: ['get', '/api/workshop/notes/{id}'],
  postWorkshopMessage: ['post', '/api/workshop/notes/{id}/messages'],
  markWorkshopRead: ['put', '/api/workshop/notes/{id}/read'],
  updateWorkshopSettings: ['put', '/api/workshop/settings'],
  openWorkshopScrum: ['post', '/api/workshop/scrums'],
  saveWorkshopDecision: ['put', '/api/workshop/scrums/{scrumId}/items/{id}/decision'],
  retryWorkshopJob: ['post', '/api/workshop/jobs/{jobId}/retry'],
}

// Keys already used in the frontend. Nested objects have their own allowlist.
const fields = {
  PublicNote: 'id title memo link publishedAt',
  Task: 'id state title category categorySource created messages publication',
  TaskMessage: 'task role content',
  TaskSubmission: 'task message',
  AcceptedTask: 'id',
  PrivateNote: 'id title category categorySource memo createdAt updatedAt publication',
  NoteSubmission: 'memo mode requestId roles classify',
  NoteEdit: 'memo',
  CategoryInput: 'category',
  ManualCategory: 'category categorySource',
  PublicationInput: 'title memo link',
  Workshop: 'available settings inbox scrums activity',
  'Workshop.activity': 'secretary inventor critic',
  WorkshopActivity: 'queued running',
  WorkshopSettings: 'enabled time timezone',
  WorkshopSettingsInput: 'enabled time',
  WorkshopMessage: 'id author text createdAt',
  WorkshopMessageInput: 'text requestId role',
  WorkshopReadInput: 'messageIds',
  WorkshopReadState: 'unread unreadAuthors firstUnreadMessageId unreadMessageIds',
  WorkshopInboxItem: 'noteId status jobId unread unreadAuthors firstUnreadMessageId message',
  WorkshopThread: 'noteId status jobId unread unreadAuthors firstUnreadMessageId unreadMessageIds messages',
  WorkshopDecisionInput: 'action text requestId task',
  WorkshopDecision: 'action text taskId createdAt',
  WorkshopScrum: 'id date createdAt status jobId items',
  'WorkshopScrum.items': 'noteId messages decision',
  RequestIdInput: 'requestId',
  WorkshopRetry: 'jobId status',
}
const scalarSchemas = new Set(['EmptyObject', 'RecordId', 'Uuid', 'Category', 'TaskState', 'ColleagueRole', 'WorkshopStatus'])
const projectedObjects = new Set(['PrivateNote', 'Workshop'])
const usedUnionField = { NoteSubmission: 'mode', WorkshopSettingsInput: 'enabled', WorkshopReadInput: 'messageIds' }

const [specPath, declarationsPath, option] = process.argv.slice(2)
if (!specPath || !declarationsPath || (option && option !== '--check')) {
  throw new Error('Usage: node scripts/project-rest-contract.mjs <devhub-api.yaml> <paths.d.ts> [--check]')
}
const spec = yaml.load(await readFile(specPath, 'utf8'))
const ast = ts.createSourceFile('paths.d.ts', await readFile(declarationsPath, 'utf8'), ts.ScriptTarget.Latest, true)
const interfaces = new Map(ast.statements.filter(ts.isInterfaceDeclaration).map(node => [node.name.text, node]))
const lookup = (object, key) => object?.members.find(member => member.name?.text === key)?.type
const schemas = lookup(interfaces.get('components'), 'schemas')
const publicTypes = new Map()
const adminTypes = new Map()

function requireSchema(name, types) {
  if (name === 'PublicNote' && types === adminTypes) {
    requireSchema(name, publicTypes)
    return name
  }
  if (types.has(name)) return name
  const schema = lookup(schemas, name)
  if (!schema || !spec.components?.schemas?.[name] || !(Object.hasOwn(fields, name) || scalarSchemas.has(name))) {
    throw new Error('Schema is missing or outside the frontend allowlist')
  }
  types.set(name, undefined)
  types.set(name, project(schema, name, types, ''))
  return name
}

function project(node, scope, types, indent) {
  if (ts.isIndexedAccessTypeNode(node)) {
    const reference = /^components\["schemas"\]\["(\w+)"\]$/.exec(node.getText())
    if (reference) return requireSchema(reference[1], types)
  }
  if (ts.isParenthesizedTypeNode(node)) return '(' + project(node.type, scope, types, indent) + ')'
  if (ts.isArrayTypeNode(node)) return project(node.elementType, scope, types, indent) + '[]'
  if (ts.isUnionTypeNode(node)) {
    const selector = usedUnionField[scope]
    const branches = selector ? node.types.filter(branch => lookup(branch, selector)) : node.types
    if (!branches.length) throw new Error('No frontend schema branch in ' + scope)
    return branches.map(branch => project(branch, scope, types, indent)).join(' | ')
  }
  if (ts.isTypeLiteralNode(node)) {
    const allowedFields = fields[scope]?.split(' ') ?? []
    const members = node.members.filter(member => {
      if (!ts.isPropertySignature(member) || !member.type) throw new Error('Unexpected property in ' + scope)
      if (allowedFields.includes(member.name.text)) return true
      if (projectedObjects.has(scope)) return false
      throw new Error('Field outside the frontend allowlist in ' + scope)
    })
    return '{\n' + members.map(member => {
      const name = member.name.text
      return indent + '  ' + name + (member.questionToken ? '?' : '') + ': ' +
        project(member.type, scope + '.' + name, types, indent + '  ')
    }).join('\n') + '\n' + indent + '}'
  }
  if (ts.isLiteralTypeNode(node) || [
    ts.SyntaxKind.StringKeyword, ts.SyntaxKind.NumberKeyword, ts.SyntaxKind.BigIntKeyword, ts.SyntaxKind.BooleanKeyword,
  ].includes(node.kind)) return node.getText()
  if (scope === 'EmptyObject' && node.getText() === 'Record<string, never>') return node.getText()
  throw new Error('Unsupported declaration in ' + scope)
}

function payloadType(schema, types, selectedSchema) {
  if (schema.type === 'array') return payloadType(schema.items, types) + '[]'
  if (schema.type === 'null') return 'null'
  const name = /^#\/components\/schemas\/(\w+)$/.exec(schema.$ref)?.[1]
  if (!selectedSchema || name === selectedSchema) return requireSchema(name, types)
  const alternatives = spec.components?.schemas?.[name]?.oneOf
  if (!alternatives?.some(item => item.$ref === '#/components/schemas/' + selectedSchema)) {
    throw new Error('Selected response schema is no longer declared')
  }
  return requireSchema(selectedSchema, types)
}

const responseSchemas = new Map()
function responseSchema(schema, scope, selectedSchema) {
  if (schema.$ref) {
    const name = selectedSchema ?? /^#\/components\/schemas\/(\w+)$/.exec(schema.$ref)?.[1]
    if (!adminTypes.has(name) && !publicTypes.has(name)) throw new Error('Response schema outside the frontend allowlist')
    if (!responseSchemas.has(name)) {
      responseSchemas.set(name, undefined)
      responseSchemas.set(name, responseSchema(spec.components.schemas[name], name))
    }
    return { $ref: name }
  }
  if (schema.oneOf) return { oneOf: schema.oneOf.map(branch => responseSchema(branch, scope)) }
  const { type, format, pattern, enum: values, const: exact, minimum, maximum, minItems, maxItems } = schema
  if (!['object', 'array', 'integer', 'string', 'boolean', 'null'].includes(type)) {
    throw new Error('Unsupported response schema')
  }
  if (type === 'array') return { type, minItems, maxItems, items: responseSchema(schema.items, scope) }
  if (type === 'object') {
    const properties = Object.fromEntries(Object.entries(schema.properties ?? {}).flatMap(([key, child]) => {
      if (fields[scope]?.split(' ').includes(key)) return [[key, responseSchema(child, scope + '.' + key)]]
      if (projectedObjects.has(scope)) return []
      throw new Error('Response field outside the frontend allowlist in ' + scope)
    }))
    return {
      type, properties, required: schema.required?.filter(key => Object.hasOwn(properties, key)),
      additionalProperties: projectedObjects.has(scope),
    }
  }
  // The contract's int64 upper bound exceeds the safe range of YAML's JS number.
  return { type, format, pattern, enum: values, const: exact, minimum, maximum: format === 'int64' ? undefined : maximum }
}

const operations = Object.entries(allowed).map(([name, [method, path]]) => {
  const operation = spec.paths?.[path]?.[method]
  const declaration = lookup(lookup(interfaces.get('paths'), path), method)
  if (operation?.operationId !== name || declaration?.getText() !== `operations["${name}"]`) {
    throw new Error('Contract and SDK must both declare ' + name)
  }
  const types = name === 'listPublicNotes' ? publicTypes : adminTypes
  const body = operation.requestBody?.content?.['application/json']?.schema
  const selectedSchema = name === 'updateWorkshopSettings' ? 'WorkshopSettings' : undefined
  const responses = Object.entries(operation.responses).filter(([status]) => /^2\d\d$/.test(status))
  if (name === 'listPublicNotes' && (responses.length !== 1 || responses[0][0] !== '200')) {
    throw new Error('Unexpected success status for ' + name)
  }
  const data = responses
    .map(([, response]) => payloadType(response.content['application/json'].schema, types, selectedSchema))
    .join(' | ')
  if (!data) throw new Error('Missing success responses for ' + name)
  const success = name === 'listPublicNotes' ? undefined : Object.fromEntries(responses.map(([status, response]) => [
    status, responseSchema(response.content['application/json'].schema, undefined, selectedSchema),
  ]))
  const params = [...path.matchAll(/\{(\w+)\}/g)].map(([, param]) =>
    param + ': ' + (param === 'id' ? requireSchema('RecordId', types) : 'string'))
  const inputs = [
    params.length ? 'params: { ' + params.join('; ') + ' }' : 'params?: never',
    body ? 'body: ' + payloadType(body, types) : 'body?: never',
  ]
  return { name, method: method.toUpperCase(), path, input: '{ ' + inputs.join('; ') + ' }', data, status: responses[0][0], success }
})

const banner = '// Generated by scripts/project-rest-contract.mjs.\n'
const emitTypes = types => [...types].sort(([a], [b]) => a < b ? -1 : Number(a > b))
  .map(([name, value]) => 'export type ' + name + ' = ' + value + '\n').join('\n')
const [publicRead, tasksRead, ...workroomOperations] = operations
const adminOperations = [tasksRead, ...workroomOperations]
const emitOperation = ({ method, path }) => `{ method: '${method}', path: '${path}' }`
const outputs = {
  'src/generated/public-rest.ts': banner + emitTypes(publicTypes) +
    `\nexport const listPublicNotes = { method: '${publicRead.method}', path: '${publicRead.path}', status: ${publicRead.status} } as const\n`,
  'src/generated/tasks-read.js': banner + 'export const listTasks = ' + emitOperation(tasksRead) + '\n',
  'src/generated/tasks-read.d.ts': banner +
    `export declare const listTasks: { readonly method: '${tasksRead.method}'; readonly path: '${tasksRead.path}' }\n`,
  'private/generated/admin-rest.ts': banner + "import type { PublicNote } from '../../src/generated/public-rest'\n" +
    "import { listTasks } from '../../src/generated/tasks-read.js'\n\n" + emitTypes(adminTypes) +
    '\nexport const adminOperations = {\n  listTasks,\n' + workroomOperations.map(operation =>
      '  ' + operation.name + ': ' + emitOperation(operation) + ',\n').join('') + '} as const\n' +
    '\nexport type AdminOperations = {\n' + adminOperations.map(({ name, input, data }) =>
      '  ' + name + ': { input: ' + input + '; data: ' + data + ' }\n').join('') + '}\n',
  'private/generated/admin-responses.ts': banner + "import type { ResponseSchema } from '../rest-response'\n" +
    '\nexport const schemas: Record<string, ResponseSchema> = ' +
    JSON.stringify(Object.fromEntries(responseSchemas), null, 2) + '\n' +
    '\nexport const successResponses = {\n' + adminOperations.map(({ name, success }) =>
      '  ' + name + ': ' + JSON.stringify(success) + ',\n').join('') +
    '} satisfies Record<string, Partial<Record<number, ResponseSchema>>>\n',
}

for (const [name, contents] of Object.entries(outputs)) {
  const file = new URL('../' + name, import.meta.url)
  if (option === '--check') {
    if (await readFile(file, 'utf8') !== contents) throw new Error('Generated projection differs: ' + name)
  } else {
    await writeFile(file, contents)
  }
}
