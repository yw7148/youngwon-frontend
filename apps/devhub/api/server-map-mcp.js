import { createPublicMapMcp, vercelClientAddress } from '../server/server-map-mcp.js'

const origins = ['https://devhub.youngwon.me']
if (process.env.VERCEL_URL) origins.push('https://' + process.env.VERCEL_URL)
if (process.env.VERCEL_BRANCH_URL) origins.push('https://' + process.env.VERCEL_BRANCH_URL)

const endpoint = {
  fetch: createPublicMapMcp({ origins, clientAddress: vercelClientAddress }),
}

export default endpoint
