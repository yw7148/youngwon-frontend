import { rewriteEthos } from '../../../server/ethos-rewrite.js'

const handler = {
  fetch(request) {
    // This function runs behind Vercel's edge. No generic forwarding header can supply the IP.
    const ip = process.env.VERCEL === '1' ? request.headers.get('x-vercel-forwarded-for') : undefined
    return rewriteEthos(request, { origin: 'https://' + request.headers.get('host'), ip })
  },
}

export default handler
