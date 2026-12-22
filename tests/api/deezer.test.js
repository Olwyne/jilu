import { describe, it, expect, vi, afterEach } from 'vitest'
import { handler } from '../../api/deezer.js'

function call(query, upstream = {}) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => upstream })
  vi.stubGlobal('fetch', fetchMock)
  const out = { headers: {} }
  const res = {
    setHeader: (k, v) => { out.headers[k] = v },
    status: (c) => { out.status = c; return res },
    json: (b) => { out.body = b; return res },
  }
  return handler({ method: 'GET', query, headers: {} }, res).then(() => ({ ...out, fetchMock }))
}

afterEach(() => vi.unstubAllGlobals())

describe('api/deezer', () => {
  it('refuses a path outside the list', async () => {
    const r = await call({ path: '/user/1' })
    expect(r.status).toBe(400)
    expect(r.fetchMock).not.toHaveBeenCalled()
  })

  it('forwards an allowed path with allowed params only', async () => {
    const r = await call({ path: '/artist/27/albums', limit: '100', access_token: 'x' })
    expect(r.fetchMock.mock.calls[0][0]).toBe('https://api.deezer.com/artist/27/albums?limit=100')
    expect(r.status).toBe(200)
  })

  it('turns a quota error sent with 200 into an uncached 502', async () => {
    const r = await call({ path: '/artist/27' }, { error: { code: 4 } })
    expect(r.status).toBe(502)
    expect(r.headers['Cache-Control']).toBeUndefined()
  })

  it('turns "no data" into 404', async () => {
    const r = await call({ path: '/artist/27' }, { error: { code: 800 } })
    expect(r.status).toBe(404)
  })
})
