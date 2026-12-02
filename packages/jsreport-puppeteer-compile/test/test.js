const JsReport = require('@jsreport/jsreport-core')
require('should')

describe('single executable', () => {
  function createReporter () {
    return JsReport()
      .use(require('../')())
      .use(require('@jsreport/jsreport-chrome-pdf')({
        launchOptions: {
          args: ['--no-sandbox']
        }
      }))
  }

  it('should add chrome archive', async function () {
    this.timeout(60000)

    let reporter = createReporter()

    let pathToArchive
    const values = {}

    reporter.compilation = {
      resource () {},
      resourceInTemp (name, path) {
        pathToArchive = path
      },
      value (name, value) {
        values[name] = value
      }
    }

    await reporter.init()

    reporter = createReporter()

    reporter.execution = {
      resourceTempPath () {
        return pathToArchive
      },
      value (name) {
        return values[name]
      }
    }

    await reporter.init()

    const request = {
      template: { content: 'Foo', recipe: 'chrome-pdf', engine: 'none' }
    }

    const res = await reporter.render(request)
    res.content.toString().should.containEql('%PDF')
  })
})
