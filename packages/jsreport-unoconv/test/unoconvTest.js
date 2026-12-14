const should = require('should')
const fs = require('fs')
const os = require('os')
const jsreport = require('@jsreport/jsreport-core')
const path = require('path')

describe('unoconv', () => {
  let reporter

  beforeEach(() => {
    reporter = jsreport()
      .use(require('../')({
        command: `python ${path.join(__dirname, 'unoconv.py')}`
      }))
      .use(require('@jsreport/jsreport-html-to-xlsx')())
    return reporter.init()
  })

  afterEach(() => reporter.close())

  it('should be able to convert xlsx to pdf', async () => {
    const result = await reporter.render({
      template: {
        engine: 'none',
        recipe: 'html-to-xlsx',
        content: '<table><tr><td>Hello</td></tr></table>',
        unoconv: {
          format: 'pdf'
        }
      },
      data: {
        name: 'John'
      }
    })
    result.meta.fileExtension.should.be.eql('pdf')
    result.meta.contentType.should.be.eql('application/pdf')
    result.content.toString().should.startWith('%PDF')
  })
})

describe('unoconv (security)', () => {
  let reporter
  let markerPath

  beforeEach(() => {
    markerPath = path.join(os.tmpdir(), `jsreport-unoconv-marker-${Date.now()}`)
    // the worker inherits the env, the test payload references the marker path through it
    // so the payload does not need to contain "/"
    process.env.JSREPORT_UNOCONV_TEST_MARKER = markerPath

    reporter = jsreport()
      .use(require('../')({
        command: `python ${path.join(__dirname, 'unoconv.py')}`
      }))
      .use(require('@jsreport/jsreport-text')())
    return reporter.init()
  })

  afterEach(async () => {
    delete process.env.JSREPORT_UNOCONV_TEST_MARKER
    fs.rmSync(markerPath, { force: true })
    await reporter.close()
  })

  it('should not run shell commands passed in the file extension', async () => {
    let renderError

    try {
      await reporter.render({
        template: {
          engine: 'none',
          recipe: 'text',
          content: 'hello',
          fileExtension: 'txt;touch $JSREPORT_UNOCONV_TEST_MARKER;#',
          unoconv: {
            format: 'pdf'
          }
        }
      })
    } catch (e) {
      renderError = e
    }

    fs.existsSync(markerPath).should.be.false('the shell command in the file extension was executed')
    should(renderError).be.ok()
    renderError.message.should.match(/Invalid file extension .* in response meta/)
  })
})
