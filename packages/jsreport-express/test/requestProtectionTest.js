const request = require('supertest')
const JsReport = require('@jsreport/jsreport-core')
const requestProtection = require('../lib/requestProtection')
require('should')

describe('browser request protection', () => {
  const report = { template: { content: 'hello', recipe: 'html', engine: 'none' } }
  const form = { renderRequestContent: JSON.stringify(report) }
  const host = 'reports.test:5488'
  const origin = 'http://' + host
  const trusted = 'https://app.test'
  let reporter
  let client

  async function init (options) {
    reporter = JsReport().use(require('../')({ start: false, ...options }))
    await reporter.init()
    client = request(reporter.express.app)
  }

  afterEach(async () => {
    if (reporter) await reporter.close()
    reporter = null
  })

  function render () {
    return client.post('/api/report/example').set('Host', host)
  }

  it('preserves same-origin browser form rendering and JSON API calls', async () => {
    await init()
    await render().set('Origin', origin).type('form').send(form).expect(200, 'hello')
    await render().set('Referer', origin + '/studio?x=1').type('form').send(form).expect(200, 'hello')
    await render().set('Sec-Fetch-Site', 'same-origin').type('form').send(form).expect(200, 'hello')
    await render().type('application/json; charset=utf-8').send(report).expect(200, 'hello')
  })

  it('rejects untrusted origins before parsing or rendering, even without authentication', async () => {
    await init()
    let renders = 0
    reporter.beforeRenderListeners.add('count', () => { renders++ })

    for (const value of ['null', 'invalid', 'https://' + host, 'http://reports.test', 'http://reports.test.other:5488', origin + '/path', origin + ' ' + trusted]) {
      await render().set('Origin', value).set('Referer', origin).set('Sec-Fetch-Site', 'same-origin')
        .type('form').send(form).expect(403)
    }

    await render().set('Origin', trusted).set('X-Forwarded-Host', 'app.test')
      .set('X-Forwarded-Proto', 'https').send(report).expect(403)
    await render().set('Origin', trusted).type('json').send('invalid json').expect(403)
    renders.should.equal(0)
  })

  it('checks every write method and rejects untrusted browser metadata', async () => {
    await init()
    for (const method of ['post', 'put', 'patch', 'delete', 'merge']) {
      await client[method]('/odata/templates').set('Origin', trusted).send({}).expect(403)
    }

    for (const referer of ['invalid', trusted + '/studio']) {
      await render().set('Referer', referer).set('Sec-Fetch-Site', 'same-origin').send(report).expect(403)
    }

    for (const site of ['cross-site', 'same-site', 'none', 'invalid']) {
      await render().set('Sec-Fetch-Site', site).send(report).expect(403)
    }
  })

  it('accepts server requests without browser headers or a session cookie', async () => {
    await init()
    await render().type('form').send(form).expect(200, 'hello')
    await render().type('text').send(JSON.stringify(report)).expect(200, 'hello')
    await render().set('Cookie', 'other=value').send(report).expect(200, 'hello')
  })

  it('rejects writes carrying the session cookie without browser origin information', async () => {
    await init()
    await render().set('Cookie', 'session=example').send(report).expect(403)
    await render().set('Cookie', 'other=value; session=example').type('form').send(form).expect(403)
  })

  it('uses the same trusted origins for CORS, preflight and form posts behind a proxy', async () => {
    const publicOrigin = 'https://reports.test'
    await init({ csrf: { publicOrigin, allowedOrigins: [trusted] } })
    await render().set('Origin', publicOrigin).send(report).expect(200, 'hello')
    await render().set('Origin', origin).send(report).expect(403)
    await render().set('Origin', trusted).type('form').send(form)
      .expect('Access-Control-Allow-Origin', trusted).expect('Vary', /Origin/).expect(200, 'hello')
    await client.options('/api/report').set('Origin', trusted)
      .set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'Authorization')
      .expect('Access-Control-Allow-Origin', trusted).expect('Access-Control-Allow-Headers', /Authorization/i).expect(204)

    const untrusted = trusted + '.other'
    const preflight = await client.options('/api/report').set('Origin', untrusted)
      .set('Access-Control-Request-Method', 'POST').expect(403)
    preflight.headers.should.not.have.property('access-control-allow-origin')
    const read = await client.get('/api/version').set('Origin', untrusted).expect(200)
    read.headers.should.not.have.property('access-control-allow-origin')
  })

  it('still checks writes when CORS is disabled', async () => {
    await init({ cors: { enabled: false } })
    await render().set('Origin', trusted).send(report).expect(403)
    const res = await render().set('Origin', origin).send(report).expect(200)
    res.headers.should.not.have.property('access-control-allow-origin')
  })

  it('rejects malformed origin configuration at setup', () => {
    for (const value of ['null', '*', 'https://*.test', 'https://app.test/path', 'file:///tmp']) {
      const configure = () => requestProtection({ csrf: { allowedOrigins: [value] } })
      configure.should.throw(/Invalid.*origin/)
    }
  })
})
