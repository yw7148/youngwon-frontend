import { resolve } from 'node:path'
import { adminUI } from '../server/admin-ui.js'

export default async function handler(req, res) {
  const result = await adminUI(
    req.method,
    req.headers.authorization,
    process.env.VITE_DEVHUB_API_ORIGIN || 'https://devhub-api.youngwon.me',
    resolve(process.cwd(), '.private/admin.js'),
  )
  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value)
  res.statusCode = result.status
  res.end(result.body)
}
