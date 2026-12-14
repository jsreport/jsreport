const should = require('should')
const os = require('os')
const fs = require('fs')
const path = require('path')
const Reporter = require('@jsreport/jsreport-core')

describe('npm', function () {
  let reporter

  beforeEach(async () => {
    reporter = Reporter({
      rootDirectory: process.cwd(),
      trustUserCode: true,
      workers: {
        numberOfWorkers: 1
      }
    })
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('../')())

    await reporter.init()
    if (fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules'))) {
      fs.rmSync(path.join(reporter.options.tempDirectory, 'npm', 'modules'), { recursive: true })
    }
  })

  afterEach(() => reporter.close())

  it('jsreport.npm.require should work for packages dynamically installed to temp', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment = await jsreport.npm.require('moment@2.25.3')

          function test() {
            return moment().format('YYYY-MM-DD')
          }
        `
      }
    })
    res.content.toString().should.be.eql(require('moment')().format('YYYY-MM-DD'))
    fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules', 'moment@2.25.3')).should.be.ok()
  })

  it('jsreport.npm.require should support multiple package versions at the same time', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment1 = await jsreport.npm.require('moment@2.25.3')
          const moment2 = await jsreport.npm.require('moment@2.26.0')

          function test() {
            return moment1 === moment2 ? 'equals' : 'not'
          }
        `
      }
    })
    res.content.toString().should.be.eql('not')
  })

  it('jsreport.npm.require should work for scoped packages and module path', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const defaults = await jsreport.npm.require('@jsreport/jsreport-core@3.11.4/lib/main/defaults')

          function test() {
            return defaults.getDefaultLoadConfig()
          }
        `
      }
    })
    res.content.toString().should.be.eql('false')
    fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules', '@jsreport-jsreport-core@3.11.4')).should.be.ok()
  })

  it('jsreport.npm.require should be cleared from require cache in second request', async () => {
    await reporter.render({
      template: {
        content: 'foo',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment = await jsreport.npm.require('moment@2.29.1')
          moment.foo = 'xxxx'
        `
      }
    })
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment = await jsreport.npm.require('moment@2.29.1')
          function test() {
            return moment.foo
          }
        `
      }
    })
    res.content.toString().should.not.be.eql('xxxx')
  })

  it('should expose npmModule helper', async () => {
    const res = await reporter.render({
      template: {
        content: '{{npmModule "moment@2.29.1"}}',
        engine: 'handlebars',
        recipe: 'html'
      }
    })
    res.content.toString().should.containEql('moment')
  })

  it('should expose npmModule helper working with scoped module and path', async () => {
    const res = await reporter.render({
      template: {
        content: '{{npmModule "@jsreport/jsreport-core@3.11.4/lib/main/defaults"}}',
        engine: 'handlebars',
        recipe: 'html'
      }
    })
    res.content.toString().should.containEql('jsreport')
  })

  it('jsreport.npm.require should work for ESM package that only defines "exports"', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const got = await jsreport.npm.require('got@16.2.0')

          function test() {
            return typeof got.default + ' ' + typeof got.HTTPError
          }
        `
      }
    })
    res.content.toString().should.be.eql('function function')
    fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules', 'got@16.2.0')).should.be.ok()
  })

  it('jsreport.npm.require should work for ESM package with .mjs entry in "exports"', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const { hash } = await jsreport.npm.require('ohash@2.0.12')

          function test() {
            return hash({ a: 1, b: 2 }) === hash({ b: 2, a: 1 })
          }
        `
      }
    })
    res.content.toString().should.be.eql('true')
  })

  it('jsreport.npm.require should work for module path of ESM package defined in "exports"', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const { isEqual, diff } = await jsreport.npm.require('ohash@2.0.12/utils')

          function test() {
            return isEqual({ a: 1 }, { a: 1 }) + ' ' + diff({ a: 1 }, { a: 2 }).length
          }
        `
      }
    })
    res.content.toString().should.be.eql('true 1')
  })
})

describe('npm with disabled isolateModules', function () {
  let reporter

  beforeEach(async () => {
    reporter = Reporter({
      rootDirectory: process.cwd(),
      trustUserCode: true,
      sandbox: {
        isolateModules: false
      },
      workers: {
        numberOfWorkers: 1
      }
    })
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('../')())

    await reporter.init()

    if (fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules'))) {
      fs.rmSync(path.join(reporter.options.tempDirectory, 'npm', 'modules'), { recursive: true })
    }
  })

  afterEach(() => reporter.close())

  it('jsreport.npm.require should work for ESM package that only defines "exports"', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const got = await jsreport.npm.require('got@16.2.0')

          function test() {
            return typeof got.default + ' ' + typeof got.HTTPError
          }
        `
      }
    })
    res.content.toString().should.be.eql('function function')
    fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules', 'got@16.2.0')).should.be.ok()
  })

  it('jsreport.npm.require should work for ESM package with .mjs entry in "exports"', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const { hash } = await jsreport.npm.require('ohash@2.0.12')

          function test() {
            return hash({ a: 1, b: 2 }) === hash({ b: 2, a: 1 })
          }
        `
      }
    })
    res.content.toString().should.be.eql('true')
  })

  it('jsreport.npm.require should work for module path of ESM package defined in "exports"', async () => {
    const res = await reporter.render({
      template: {
        content: '{{test}}',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const { isEqual, diff } = await jsreport.npm.require('ohash@2.0.12/utils')

          function test() {
            return isEqual({ a: 1 }, { a: 1 }) + ' ' + diff({ a: 1 }, { a: 2 }).length
          }
        `
      }
    })
    res.content.toString().should.be.eql('true 1')
  })
})

describe('npm with disabled trustUserCode', function () {
  let reporter

  beforeEach(() => {
    reporter = Reporter({
      rootDirectory: process.cwd(),
      trustUserCode: false
    })
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('../')())

    return reporter.init()
  })

  afterEach(() => reporter.close())

  it('jsreport.npm.require should be rejected', async () => {
    return reporter.render({
      template: {
        content: '',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment = await jsreport.npm.require('moment@2.29.1')
        `
      }
    }).should.be.rejectedWith(/require/)
  })
})

describe('npm with disabled trustUserCode but enabled npm.allowedModules[]', function () {
  let reporter

  beforeEach(() => {
    reporter = Reporter({
      rootDirectory: process.cwd(),
      trustUserCode: false
    })
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('../')({
        allowedModules: ['moment']
      }))

    return reporter.init()
  })

  afterEach(() => reporter.close())

  it('jsreport.npm.require should work', async () => {
    await reporter.render({
      template: {
        content: '',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment = await jsreport.npm.require('moment@2.29.1')
        `
      }
    })
  })
})

describe('npm with disabled trustUserCode and custom npm.allowedModules[]', function () {
  let reporter
  let markerPath
  let secretPath
  const secretToken = 'jsreport-npm-secret-token'

  beforeEach(async () => {
    markerPath = path.join(os.tmpdir(), `jsreport-npm-marker-${Date.now()}`)
    secretPath = path.join(os.tmpdir(), `jsreport-npm-secret-${Date.now()}.json`)
    fs.writeFileSync(secretPath, JSON.stringify({ secret: secretToken }))
    // the worker inherits the env, the test payload references the marker path through it
    // so the payload does not need to contain "/"
    process.env.JSREPORT_NPM_TEST_MARKER = markerPath

    reporter = Reporter({
      rootDirectory: process.cwd(),
      trustUserCode: false,
      workers: {
        numberOfWorkers: 1
      }
    })
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('../')({
        allowedModules: ['moment']
      }))

    await reporter.init()
  })

  afterEach(async () => {
    delete process.env.JSREPORT_NPM_TEST_MARKER
    fs.rmSync(markerPath, { force: true })
    fs.rmSync(secretPath, { force: true })
    await reporter.close()
  })

  it('jsreport.npm.require should not run shell commands passed in the module version', async () => {
    let renderError

    let command = ';touch $JSREPORT_NPM_TEST_MARKER;'

    if (process.platform === 'win32') {
      command = ' & type nul > "%JSREPORT_NPM_TEST_MARKER%"'
    }

    try {
      await reporter.render({
        template: {
          content: '',
          engine: 'handlebars',
          recipe: 'html',
          helpers: `
            const jsreport = require('jsreport-proxy')
            await jsreport.npm.require('moment@2.29.1${command}')
          `
        }
      })
    } catch (e) {
      renderError = e
    }

    fs.existsSync(markerPath).should.be.false('the shell command in the module version was executed')
    should(renderError).be.ok()
    renderError.message.should.match(/is not valid, use an exact version/)
  })

  it('jsreport.npm.require should not install other package through npm alias in the module version', async () => {
    await reporter.render({
      template: {
        content: '',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          await jsreport.npm.require('moment@npm:is-number')
        `
      }
    }).should.be.rejectedWith(/is not valid, use an exact version/)

    fs.existsSync(path.join(reporter.options.tempDirectory, 'npm', 'modules', 'moment@npm:is-number')).should.be.false()
  })

  it('jsreport.npm.require should not load files outside of the installed module', async () => {
    const modulePath = path.join(reporter.options.tempDirectory, 'npm', 'modules', 'moment@2.29.1', 'node_modules', 'moment')
    const pathOutsideModule = path.relative(modulePath, secretPath).split(path.sep).join('/')

    let res
    let renderError

    try {
      res = await reporter.render({
        template: {
          content: '{{test}}',
          engine: 'handlebars',
          recipe: 'html',
          helpers: `
            const jsreport = require('jsreport-proxy')
            const loaded = await jsreport.npm.require('moment@2.29.1/${pathOutsideModule}')

            function test () {
              return JSON.stringify(loaded)
            }
          `
        }
      })
    } catch (e) {
      renderError = e
    }

    if (res) {
      res.content.toString().should.not.containEql(secretToken)
    }

    should(renderError).be.ok()
    renderError.message.should.match(/can not contain "\.\." segments/)
  })

  it('jsreport.npm.module should not read files outside of the installed module', async () => {
    const modulePath = path.join(reporter.options.tempDirectory, 'npm', 'modules', 'moment@2.29.1', 'node_modules', 'moment')
    const pathOutsideModule = path.relative(modulePath, secretPath).split(path.sep).join('/')

    let res
    let renderError

    try {
      res = await reporter.render({
        template: {
          content: `{{{npmModule "moment@2.29.1/${pathOutsideModule}"}}}`,
          engine: 'handlebars',
          recipe: 'html'
        }
      })
    } catch (e) {
      renderError = e
    }

    if (res) {
      res.content.toString().should.not.containEql(secretToken)
    }

    should(renderError).be.ok()
    renderError.message.should.match(/can not contain "\.\." segments/)
  })
})

describe('npm with disabled trustUserCode but enabled npm.allowedModules=*', function () {
  let reporter

  beforeEach(() => {
    reporter = Reporter({
      rootDirectory: process.cwd(),
      trustUserCode: false
    })
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('../')({
        allowedModules: '*'
      }))

    return reporter.init()
  })

  afterEach(() => reporter.close())

  it('jsreport.npm.require should work', async () => {
    await reporter.render({
      template: {
        content: '',
        engine: 'handlebars',
        recipe: 'html',
        helpers: `
          const jsreport = require('jsreport-proxy')
          const moment = await jsreport.npm.require('moment@2.29.1')
        `
      }
    })
  })
})
