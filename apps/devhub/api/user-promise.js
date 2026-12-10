import { userPromise } from '../server/user-promise.js'

export default async function handler(req, res) {
  await userPromise(req, res, process.env)
}
