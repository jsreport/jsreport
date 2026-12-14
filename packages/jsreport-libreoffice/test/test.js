const should = require('should')
const fs = require('fs')
const os = require('os')
const path = require('path')
const jsreport = require('@jsreport/jsreport-core')

describe('libreoffice', () => {
  let reporter

  beforeEach(() => {
    reporter = jsreport()
      .use(require('../')())
      .use(require('@jsreport/jsreport-html-to-xlsx')())
      .use(require('@jsreport/jsreport-scripts')())
    return reporter.init()
  })

  afterEach(() => reporter.close())

  it('should be able to convert xlsx to pdf', async () => {
    const result = await reporter.render({
      template: {
        engine: 'none',
        recipe: 'html-to-xlsx',
        content: '<table><tr><td>Hello</td></tr></table>',
        libreOffice: {
          format: 'pdf'
        }
      }
    })
    result.meta.fileExtension.should.be.eql('pdf')
    result.meta.contentType.should.be.eql('application/pdf')
    result.content.toString().should.startWith('%PDF')
  })

  it('should export jsreport.libreOffice.convert to the scripts', async () => {
    const result = await reporter.render({
      template: {
        engine: 'none',
        recipe: 'html-to-xlsx',
        content: '<table><tr><td>Hello</td></tr></table>',
        scripts: [{
          content: `
          const jsreport = require('jsreport-proxy')
          async function afterRender(req, res) {
            const pdf = await jsreport.libreOffice.convert(res.content, 'pdf', {
              pdfExportSelectPdfVersion: 15
            })
            res.content = pdf.content
          }
          `
        }]

      }
    })
    result.content.toString().should.startWith('%PDF')
    result.content.toString().should.containEql('1.5')
  })

  it('should export jsreport.libreOffice.print to the scripts', async () => {
    await reporter.render({
      template: {
        engine: 'none',
        recipe: 'html',
        content: 'hello',
        scripts: [{
          content: `
          const jsreport = require('jsreport-proxy')
          async function afterRender(req, res) {
            await jsreport.libreOffice.print(res.content, 'default')
          }
          `
        }]

      }
    })
  })
})

describe('libreoffice (security)', () => {
  let reporter
  let secretPath
  let formatWithPathOutsideTemp
  const secretToken = 'jsreport-libreoffice-secret-token'

  beforeEach(() => {
    secretPath = path.join(os.tmpdir(), `jsreport-libreoffice-secret-${Date.now()}.txt`)
    fs.writeFileSync(secretPath, secretToken)
    // enough "../" to reach the root from the temp directory, then the absolute path of the file
    formatWithPathOutsideTemp = 'pdf/' + '../'.repeat(30) + secretPath.split(path.sep).filter(Boolean).join('/')

    reporter = jsreport()
      .use(require('../')())
      .use(require('@jsreport/jsreport-scripts')())
    return reporter.init()
  })

  afterEach(async () => {
    fs.rmSync(secretPath, { force: true })
    await reporter.close()
  })

  it('should not read files outside of the temp directory through template.libreOffice.format', async () => {
    let res
    let renderError

    try {
      res = await reporter.render({
        template: {
          engine: 'none',
          recipe: 'html',
          content: 'hello',
          libreOffice: {
            format: formatWithPathOutsideTemp
          }
        }
      })
    } catch (e) {
      renderError = e
    }

    if (res) {
      res.content.toString().should.not.containEql(secretToken)
    }

    should(renderError).be.ok()
    renderError.message.should.match(/LibreOffice format .* is not valid/)
  })

  it('should not read files outside of the temp directory through jsreport.libreOffice.convert', async () => {
    let res
    let renderError

    try {
      res = await reporter.render({
        template: {
          engine: 'none',
          recipe: 'html',
          content: 'hello',
          scripts: [{
            content: `
            const jsreport = require('jsreport-proxy')
            async function afterRender(req, res) {
              const result = await jsreport.libreOffice.convert(res.content, ${JSON.stringify(formatWithPathOutsideTemp)})
              res.content = result.content
            }
            `
          }]
        }
      })
    } catch (e) {
      renderError = e
    }

    if (res) {
      res.content.toString().should.not.containEql(secretToken)
    }

    should(renderError).be.ok()
    renderError.message.should.match(/LibreOffice format .* is not valid/)
  })
})
