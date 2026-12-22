import { authenticated, onlyGet, pickParams, CACHE } from './_proxy.js'

const ALLOWED_PATHS = [/^\/search\/artist$/, /^\/artist\/\d+$/, /^\/artist\/\d+\/albums$/, /^\/album\/\d+\/tracks$/]

export async function handler(req, res) {
  if (!onlyGet(req, res)) return
  const { path } = req.query
  if (typeof path !== 'string' || !ALLOWED_PATHS.some((re) => re.test(path))) {
    res.status(400).json({ error: 'invalid path' })
    return
  }
  try {
    const upstream = await fetch(`https://api.deezer.com${path}?${pickParams(req.query, ['q', 'limit'])}`, { signal: AbortSignal.timeout(10_000) })
    const json = await upstream.json()
    // Deezer renvoie ses erreurs (quota compris) avec un statut 200 : ne jamais les relayer ni les mettre en cache comme une réponse
    if (!upstream.ok || json.error) {
      res.status(json.error?.code === 800 ? 404 : 502).json({ error: 'upstream error' })
      return
    }
    res.setHeader('Cache-Control', CACHE)
    res.status(200).json(json)
  } catch {
    res.status(502).json({ error: 'upstream error' })
  }
}

export default authenticated(handler)
