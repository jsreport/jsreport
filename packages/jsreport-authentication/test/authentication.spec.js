process.env.debug = 'jsreport'
require('should')
const request = require('supertest')
const should = require('should')
const jsreport = require('@jsreport/jsreport-core')

const CUSTOM_USERS = [{ username: 'jsreport', password: 'jsreport' }, { username: 'cAdmin', isAdmin: true, password: '1234' }]
const CUSTOM_USER = CUSTOM_USERS[0]
const CUSTOM_ADMIN_USER = CUSTOM_USERS[1]

describe('authentication', () => {
  let reporter

  beforeEach(async () => {
    reporter = jsreport({
      extensions: {
        authentication: {
          cookieSession: {
            secret: 'foo',
            cookie: { domain: 'local.net' }
          },
          admin: { username: 'admin', password: 'password' }
        }
      }
    })
    reporter.use(require('../')())
    reporter.use(require('@jsreport/jsreport-express')())
    reporter.use(require('@jsreport/jsreport-studio')())

    await reporter.init()

    for (const user of CUSTOM_USERS) {
      await reporter.documentStore.collection('users').insert({ ...user })
    }
  })

  afterEach(() => reporter.close())

  it('should alias username to name during insert', async () => {
    await reporter.documentStore.collection('users').insert({
      username: 'foo',
      password: 'password'
    })
    const user = await reporter.documentStore.collection('users').findOne({ username: 'foo' })
    user.name.should.be.eql('foo')
  })

  it('should alias username to name during update', async () => {
    await reporter.documentStore.collection('users').insert({
      username: 'foo',
      password: 'password'
    })
    await reporter.documentStore.collection('users').update({ username: 'foo' }, { $set: { username: 'change' } })

    const user = await reporter.documentStore.collection('users').findOne({ username: 'change' })
    user.name.should.be.eql('change')
  })

  it('should alias name during insert', async () => {
    await reporter.documentStore.collection('users').insert({
      name: 'foo',
      password: 'password'
    })
    const user = await reporter.documentStore.collection('users').findOne({ name: 'foo' })
    user.username.should.be.eql('foo')
  })

  it('should alias name during update', async () => {
    await reporter.documentStore.collection('users').insert({
      name: 'foo',
      password: 'password'
    })
    await reporter.documentStore.collection('users').update({ name: 'foo' }, { $set: { name: 'change' } })

    const user = await reporter.documentStore.collection('users').findOne({ name: 'change' })
    user.username.should.be.eql('change')
  })

  it('should respond with login without cookie', () => {
    return request(reporter.express.app)
      .get('/')
      .expect(/<h1>jsreport<\/h1>/)
  })

  async function login () {
    const res = await request(reporter.express.app).post('/login')
      .set('Host', 'reports.test')
      .set('Origin', 'http://reports.test')
      .type('form')
      .send({ username: 'admin', password: 'password' })
      .expect(302)

    return res.headers['set-cookie'][0]
  }

  it('should default the session to SameSite=Lax and retain custom cookie options', async () => {
    const cookie = await login()
    cookie.should.match(/; samesite=lax/i)
    cookie.should.match(/; httponly/i)
    cookie.should.match(/; domain=local.net/i)

    await request(reporter.express.app).get('/api/version')
      .set('Cookie', cookie.split(';')[0])
      .expect(200)
  })

  it('should reject cross-origin form submissions before using a logged-in session', async () => {
    const client = request(reporter.express.app)
    const cookie = (await login()).split(';')[0]
    const headers = { Host: 'reports.test', Origin: 'http://other.test', Cookie: cookie }
    const report = { template: { content: 'ok', engine: 'none', recipe: 'html' } }

    await client.post('/odata/users').set(headers).type('form')
      .send({ name: 'new-user', password: 'test', isAdmin: true }).expect(403)
    should(await reporter.documentStore.collection('users').findOne({ name: 'new-user' })).not.be.ok()
    await client.post('/studio/hierarchyMove').set(headers).type('form').send({}).expect(403)
    await client.post('/api/report').set(headers).type('form').send({ renderRequestContent: JSON.stringify(report) }).expect(403)
    await client.post('/logout').set(headers).expect(403)
    await client.post('/api/report').set('Cookie', cookie).send(report).expect(403)
    await client.post('/api/report').set({ ...headers, Origin: 'http://reports.test' }).send(report).expect(200, 'ok')
  })

  it('should check origin before login or Basic challenges and preserve JSON API authentication', async () => {
    const client = request(reporter.express.app)
    const report = { template: { content: 'ok', engine: 'none', recipe: 'html' } }

    await client.post('/login').set('Origin', 'http://other.test').type('form').send({}).expect(403)
    const res = await client.post('/odata/users').set('Origin', 'http://other.test').type('form').send({}).expect(403)
    res.headers.should.not.have.property('www-authenticate')
    await client.post('/api/report').auth('admin', 'password').set('Origin', 'null').send(report).expect(403)
    await client.post('/api/report').auth('admin', 'password').send(report).expect(200, 'ok')
  })

  it('should allow bodyless OData deletes with Basic auth but reject untrusted browser requests', async () => {
    const client = request(reporter.express.app)
    const templates = reporter.documentStore.collection('templates')
    const { _id } = await templates.insert({ name: 'test-delete', engine: 'none', recipe: 'html', content: 'ok' })
    const url = `/odata/templates(${_id})`

    await client.delete(url).expect(401)
    await client.delete(url).auth('admin', 'password').set('Origin', 'http://other.test').expect(403)
    await client.delete(url).auth('admin', 'password').set('Sec-Fetch-Site', 'cross-site').expect(403)
    await client.delete(url).auth('admin', 'password').set('Cookie', (await login()).split(';')[0]).expect(403)
    should(await templates.findOne({ _id })).be.ok()

    await client.delete(url).auth('admin', 'password').expect(204)
    should(await templates.findOne({ _id })).not.be.ok()
  })

  it('should 401 when calling api/report with route param with extension', () => {
    return request(reporter.express.app).post('/api/report/foo.js')
      .send({ template: { content: 'foo', engine: 'none', recipe: 'html' } })
      .expect(401)
  })

  it('should 401 when calling api without auth header', () => {
    return request(reporter.express.app).get('/api/version')
      .expect(401)
  })

  it('should 200 when calling api with auth header', () => {
    return request(reporter.express.app).get('/api/version')
      .set('Authorization', 'Basic ' + Buffer.from('admin:password').toString('base64'))
      .expect(200)
  })

  it('should 400 when returnUrl is absolute', () => {
    return request(reporter.express.app).post('/login?returnUrl=https://jsreport.net')
      .set('Sec-Fetch-Site', 'same-origin')
      .type('form')
      .send({ username: 'admin', password: 'password' })
      .expect(400)
  })

  it('should 400 when returnUrl contains backslash', () => {
    return request(reporter.express.app).post('/login?returnUrl=/\\evil.com')
      .set('Sec-Fetch-Site', 'same-origin')
      .type('form')
      .send({ username: 'admin', password: 'password' })
      .expect(400)
  })

  it('should 400 when returnUrl contains a double url encoded forward slash', () => {
    return request(reporter.express.app).post('/login?returnUrl=%252f%252fevil.com')
      .set('Sec-Fetch-Site', 'same-origin')
      .type('form')
      .send({ username: 'admin', password: 'password' })
      .expect(400)
  })

  it('should 400 when returnUrl contains a tab before a protocol-relative host', () => {
    // browsers strip tab/newline/CR from a URL before parsing it, so "/\t/evil.com"
    // is read as "//evil.com", a redirect to a different host
    return request(reporter.express.app).post('/login?returnUrl=' + encodeURIComponent('/\t/evil.com'))
      .set('Sec-Fetch-Site', 'same-origin')
      .type('form')
      .send({ username: 'admin', password: 'password' })
      .expect(400)
  })

  it('should 400 when returnUrl contains a newline before a protocol-relative host', () => {
    return request(reporter.express.app).post('/login?returnUrl=' + encodeURIComponent('/\n/evil.com'))
      .set('Sec-Fetch-Site', 'same-origin')
      .type('form')
      .send({ username: 'admin', password: 'password' })
      .expect(400)
  })

  it('should add the req.context.user', () => {
    return new Promise((resolve, reject) => {
      reporter.documentStore.collection('templates').beforeFindListeners.add('test', this, (q, proj, req) => {
        if (!req.context.user || !req.context.user.name) {
          return reject(new Error('req.context.user not set'))
        }
        resolve()
      })

      request(reporter.express.app).get('/odata/templates')
        .set('Authorization', 'Basic ' + Buffer.from('admin:password').toString('base64'))
        .expect(200).catch(reject)
    })
  })

  describe('login block', () => {
    const tryLogin = (user) => {
      let cookie

      return async function (useCorrectCredentials) {
        let req = request(reporter.express.app).post('/login')

        if (cookie) {
          req = req.set('cookie', cookie)
        }

        let res = (
          await req.set('Sec-Fetch-Site', 'same-origin')
            .type('form')
            .send({ username: user.username, password: useCorrectCredentials ? user.password : 'nonvalid' })
            .expect(302)
        )

        cookie = res.headers['set-cookie']

        res = await request(reporter.express.app).get('/login').set('cookie', cookie)

        cookie = res.headers['set-cookie']

        return res
      }
    }

    const tryApiLogin = (user) => {
      return async function (useCorrectCredentials) {
        const res = (
          await request(reporter.express.app)
            .get('/api/version')
            .set('Authorization', 'Basic ' + Buffer.from(`${user.username}:${useCorrectCredentials ? user.password : 'nonvalid'}`).toString('base64'))
        )

        return res
      }
    }

    function common (user) {
      it(`(user: ${user.username}) should block login attempts after reaching limit`, async () => {
        const login = tryLogin(user)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i >= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.text).containEql('password or user does not exist')
          }
        }
      })

      it(`(user: ${user.username}) should block successful login after reaching limit`, async () => {
        const login = tryLogin(user)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login(i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1)

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.text).containEql('password or user does not exist')
          }
        }
      })

      it(`(user: ${user.username}) should block login attempts after reaching limit (http api)`, async () => {
        const login = tryApiLogin(user)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i >= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.statusCode).be.eql(403)
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.statusCode).be.eql(401)
            should(res.text).containEql('password or user does not exist')
          }
        }
      })

      it(`(user: ${user.username}) should block successful login after reaching limit (http api)`, async () => {
        const login = tryApiLogin(user)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login(i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1)

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.statusCode).be.eql(403)
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.statusCode).be.eql(401)
            should(res.text).containEql('password or user does not exist')
          }
        }
      })
    }

    describe('admin user', () => {
      common({ username: 'admin', password: 'password' })
    })

    describe('custom user', () => {
      it('failed login should increase failed login count', async () => {
        const login = tryLogin(CUSTOM_USER)
        let res = await login()

        should(res.text).containEql('password or user does not exist')

        let currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)

        res = await login()

        should(res.text).containEql('password or user does not exist')

        currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(2)
      })

      it('successful login should not increase failed login count', async () => {
        const login = tryLogin(CUSTOM_USER)
        let res = await login()

        should(res.text).containEql('password or user does not exist')

        let currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)

        res = await login(true)

        // login page should be not found after successfully login
        should(res.statusCode).be.eql(404)

        currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)
      })

      it('failed login should increase failed login count', async () => {
        const login = tryLogin(CUSTOM_USER)
        let res = await login()

        should(res.text).containEql('password or user does not exist')

        let currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)

        res = await login()

        should(res.text).containEql('password or user does not exist')

        currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(2)
      })

      it('successful login should not increase failed login count (http api)', async () => {
        const login = tryApiLogin(CUSTOM_USER)
        let res = await login()

        should(res.statusCode).be.eql(401)
        should(res.text).containEql('password or user does not exist')

        let currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)

        res = await login(true)

        should(res.statusCode).be.eql(200)

        currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)
      })

      it('failed login should increase failed login count (http api)', async () => {
        const login = tryApiLogin(CUSTOM_USER)
        let res = await login()

        should(res.statusCode).be.eql(401)
        should(res.text).containEql('password or user does not exist')

        let currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)

        res = await login()

        should(res.statusCode).be.eql(401)
        should(res.text).containEql('password or user does not exist')

        currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(2)
      })

      common(CUSTOM_USER)

      common(CUSTOM_ADMIN_USER)

      it('should allow login after the block time has passed', async () => {
        const login = tryLogin(CUSTOM_USER)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.text).containEql('password or user does not exist')
          }
        }

        await reporter.documentStore.collection('users').update({
          username: CUSTOM_USER.username
        }, {
          $set: {
            // 10 mins ago
            failedLoginAttemptsStart: new Date(new Date().getTime() - (10 * 60 * 1000))
          }
        })

        const res = await login(true)

        // login page should be not found after successfull login
        should(res.statusCode).be.eql(404)
      })

      it('should reset stored failed attempts to 0 after block time has passed', async () => {
        const login = tryLogin(CUSTOM_USER)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.text).containEql('password or user does not exist')
          }
        }

        await reporter.documentStore.collection('users').update({
          username: CUSTOM_USER.username
        }, {
          $set: {
            // 10 mins ago
            failedLoginAttemptsStart: new Date(new Date().getTime() - (10 * 60 * 1000))
          }
        })

        const res = await login(true)

        // login page should be not found after successfully login
        should(res.statusCode).be.eql(404)

        const currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(0)
      })

      it('should reset stored failed attempts to 1 after block time has passed', async () => {
        const login = tryLogin(CUSTOM_USER)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.text).containEql('password or user does not exist')
          }
        }

        await reporter.documentStore.collection('users').update({
          username: CUSTOM_USER.username
        }, {
          $set: {
            // 10 mins ago
            failedLoginAttemptsStart: new Date(new Date().getTime() - (10 * 60 * 1000))
          }
        })

        const res = await login()

        should(res.text).containEql('password or user does not exist')

        const currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)
      })

      it('should allow login after the block time has passed (http api)', async () => {
        const login = tryApiLogin(CUSTOM_USER)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.statusCode).be.eql(403)
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.statusCode).be.eql(401)
            should(res.text).containEql('password or user does not exist')
          }
        }

        await reporter.documentStore.collection('users').update({
          username: CUSTOM_USER.username
        }, {
          $set: {
            // 10 mins ago
            failedLoginAttemptsStart: new Date(new Date().getTime() - (10 * 60 * 1000))
          }
        })

        const res = await login(true)

        should(res.statusCode).be.eql(200)
      })

      it('should reset stored failed attempts to 0 after block time has passed (http api)', async () => {
        const login = tryApiLogin(CUSTOM_USER)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.statusCode).be.eql(403)
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.statusCode).be.eql(401)
            should(res.text).containEql('password or user does not exist')
          }
        }

        await reporter.documentStore.collection('users').update({
          username: CUSTOM_USER.username
        }, {
          $set: {
            // 10 mins ago
            failedLoginAttemptsStart: new Date(new Date().getTime() - (10 * 60 * 1000))
          }
        })

        const res = await login(true)

        should(res.statusCode).be.eql(200)

        const currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(0)
      })

      it('should reset stored failed attempts to 1 after block time has passed', async () => {
        const login = tryApiLogin(CUSTOM_USER)

        for (let i = 1; i <= reporter.authentication.usersRepository.maxFailedLoginAttempts + 1; i++) {
          const res = await login()

          if (i === reporter.authentication.usersRepository.maxFailedLoginAttempts + 1) {
            should(res.statusCode).be.eql(403)
            should(res.text).containEql('Max attempts to login has been reached')
          } else {
            should(res.statusCode).be.eql(401)
            should(res.text).containEql('password or user does not exist')
          }
        }

        await reporter.documentStore.collection('users').update({
          username: CUSTOM_USER.username
        }, {
          $set: {
            // 10 mins ago
            failedLoginAttemptsStart: new Date(new Date().getTime() - (10 * 60 * 1000))
          }
        })

        const res = await login()

        should(res.statusCode).be.eql(401)
        should(res.text).containEql('password or user does not exist')

        const currentUser = await reporter.documentStore.collection('users').findOne({
          username: CUSTOM_USER.username
        })

        should(currentUser.failedLoginAttemptsCount).be.eql(1)
      })
    })
  })
})

describe('authentication cookie duration', () => {
  let reporter

  function init (duration) {
    reporter = jsreport()
      .use(require('../')({
        cookieSession: { secret: 'foo', duration },
        admin: { username: 'admin', password: 'password' }
      }))
      .use(require('@jsreport/jsreport-express')({ start: false }))
      .use(require('@jsreport/jsreport-studio')())

    return reporter.init()
  }

  afterEach(() => reporter.close())

  for (const [label, duration, expected] of [
    ['the ten-year default', undefined, 315360000000],
    ['a configured duration in milliseconds', 3600000, 3600000]
  ]) {
    it(`should set the login cookie expiry using ${label}`, async () => {
      await init(duration)
      const start = Date.now()
      const response = await request(reporter.express.app).post('/login')
        .set('Sec-Fetch-Site', 'same-origin')
        .type('form')
        .send({ username: 'admin', password: 'password' })
        .expect(302)

      const cookie = response.headers['set-cookie'][0]
      const expires = Date.parse(cookie.match(/expires=([^;]+)/i)[1])
      // client-sessions rounds the cookie expiry up to the next whole second.
      expires.should.be.within(start + expected, Date.now() + expected + 1000)
    })
  }

  for (const duration of [0, -1, 1.5, '24h']) {
    it(`should reject an invalid cookie duration of ${duration}`, async () => {
      await init(duration).should.be.rejectedWith(/duration/)
    })
  }
})

describe('authentication with external authorization server', () => {
  let reporter

  beforeEach(async () => {
    reporter = jsreport({
      extensions: {
        authentication: {
          cookieSession: {
            secret: 'foo'
          },
          admin: { username: 'admin', password: 'password' },
          authorizationServer: {}
        }
      }
    })
    reporter.use(require('../')())
    reporter.use(require('@jsreport/jsreport-express')())
  })

  afterEach(() => reporter && reporter.close())

  it('should throw when not configuring minimum options', () => {
    return reporter.init().should.be.rejectedWith(Error)
  })
})
