import { rewriteEthos } from '../../../server/ethos-rewrite.js'

export default function handler(req, res) {
  // This function runs behind Vercel's edge. No generic forwarding header can supply the IP.
  const ip = process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : undefined
  return rewriteEthos(req, res, { origin: 'https://' + req.headers.host, ip })
}
