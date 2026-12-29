const cors = require('cors')

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

module.exports = function requestProtection (options) {
  const { allowedOrigins = [], publicOrigin } = options.csrf || {}
  const trusted = new Set(allowedOrigins.map(normalizeOrigin))
  const externalOrigin = publicOrigin != null ? normalizeOrigin(publicOrigin) : null

  const corsMiddleware = options.cors?.enabled !== false && cors({
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'MERGE'],
    exposedHeaders: ['*']
  })

  function isTrusted (req, source) {
    if (!source) return false
    if (trusted.has(source)) return true
    if (externalOrigin) return source === externalOrigin

    // Use the actual connection, not arbitrary forwarded headers.
    // Set extension.express.csrf.publicOrigin when a reverse proxy changes the protocol or host.
    const host = req.get('Host')
    return host && source === parseOrigin(`${req.socket.encrypted ? 'https' : 'http'}://${host}`)
  }

  return (req, res, next) => {
    const origin = req.get('Origin')
    const isWriteMethod = !safeMethods.has(req.method)

    if (corsMiddleware) {
      res.vary('Origin')
    }

    if (origin != null) {
      // A present Origin is authoritative, including the literal "null".
      if (isTrusted(req, parseOrigin(origin))) {
        return corsMiddleware ? corsMiddleware(req, res, next) : next()
      }

      // Allow ordinary navigates without granting cross-origin read access.
      if (!isWriteMethod && req.method !== 'OPTIONS') {
        return next()
      }
    } else {
      if (!isWriteMethod) {
        return next()
      }

      const referer = req.get('Referer')

      if (referer != null) {
        const url = URL.parse(referer)

        if (url && ['http:', 'https:'].includes(url.protocol) && isTrusted(req, url.origin)) {
          return next()
        }
      } else if (allowedWithoutOrigin(req)) {
        return next()
      }
    }

    // Reject before Passport can challenge the browser for Basic credentials.
    res.status(403).send('Forbidden: request origin could not be verified')
  }
}

function normalizeOrigin (value) {
  const origin = parseOrigin(value.replace(/\/$/, ''))

  if (!origin || value.includes('*')) {
    throw new Error(`Invalid extensions.express.csrf origin "${value}". Expected an HTTP(S) origin with no path or wildcard.`)
  }

  return origin
}

function parseOrigin (value) {
  // An Origin is a single HTTP(S) origin, never a path, credentials or a list.
  if (!/^https?:\/\/[^\s/?#@,\\]+$/i.test(value)) return null

  return URL.parse(value)?.origin
}

function allowedWithoutOrigin (req) {
  const site = req.get('Sec-Fetch-Site')

  if (site != null) return site === 'same-origin'

  // API clients can omit all three browser headers. Only allow that fallback
  // without a Studio session. Normal authentication still runs downstream.
  return !Object.hasOwn(req.cookies, 'session')
}
