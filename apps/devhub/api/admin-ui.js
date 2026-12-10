import { adminUI } from '../server/admin-ui.js'

export default async function handler(req, res) {
  const result = await adminUI(
    req.method,
    req.headers.authorization,
    process.env.VITE_DEVHUB_API_ORIGIN || 'https://devhub-api.youngwon.me',
    // Vercel's monorepo function package can run from the repository root.
    // Resolve relative to the deployed handler, not the process directory.
    new URL('../.private/admin.js', import.meta.url),
  )
  // Only fixed stage names are logged; never log credentials,
  // upstream bodies, or exception messages.
  if (result.failure) console.warn('DevHub administrator module:', result.failure)
  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value)
  res.statusCode = result.status
  res.end(result.body)
}
