const net = require('net')
const should = require('should')
const puppeteer = require('puppeteer')
const jsreport = require('@jsreport/jsreport-core')

// runs the real studio in a browser and checks that the eslint worker
// loads and its markers get to monaco
describe('studio editor lint in browser', function () {
  this.timeout(60000)

  let reporter
  let browser
  let page
  let baseUrl
  let errors

  before(async () => {
    const port = await getFreePort()

    reporter = jsreport({ httpPort: port, logger: { silent: true } })
      .use(require('@jsreport/jsreport-express')())
      .use(require('../../')())

    await reporter.init()

    baseUrl = `http://localhost:${port}`
    browser = await puppeteer.launch({ headless: 'shell', args: ['--no-sandbox'] })
  })

  after(async () => {
    if (browser) {
      await browser.close()
    }

    if (reporter) {
      await reporter.close()
    }
  })

  beforeEach(async () => {
    errors = []
    page = await browser.newPage()
    await page.setViewport({ width: 1400, height: 900 })

    page.on('pageerror', (err) => errors.push(`page: ${err.message}`))
    page.on('console', (msg) => msg.type() === 'error' && errors.push(`console: ${msg.text()}`))

    // the linter runs in a web worker, its errors don't show up as page errors
    page.on('workercreated', (worker) => {
      worker.on('console', (msg) => msg.type() === 'error' && errors.push(`worker ${worker.url()}: ${msg.text()}`))
    })
  })

  afterEach(async () => {
    if (page) {
      await page.close()
    }
  })

  it('should show eslint markers in template helpers and clear them when code is fixed', async () => {
    const helpersEditor = await openTemplateHelpers({
      helpers: [
        'function foo () {',
        '  return location.href',
        '}'
      ].join('\n')
    })

    await explainTimeout(helpersEditor.waitForSelector('.squiggly-error', { timeout: 20000 }), 'eslint markers')

    should(await readMarkerMessage(helpersEditor)).containEql("Unexpected use of 'location'. (no-restricted-globals)")

    await replaceEditorText(helpersEditor, 'const foo = 1')

    // linting is debounced, the marker should go away after the worker answers
    await explainTimeout(page.waitForFunction(
      (el) => el.querySelector('.squiggly-error') == null,
      { timeout: 20000 },
      helpersEditor
    ), 'eslint markers to clear')

    should(errors).be.eql([])
  })

  it('should show no eslint markers for valid helpers with jsreport asset call', async () => {
    const helpersEditor = await openTemplateHelpers({
      helpers: [
        '{#asset helpers.js @encoding=string}',
        'async function foo (a) {',
        "  return await fetch(a?.url ?? 'x')",
        '}',
        '',
        // a broken line to know when the worker has answered
        'debugger'
      ].join('\n')
    })

    await explainTimeout(helpersEditor.waitForSelector('.squiggly-error', { timeout: 20000 }), 'eslint markers')

    // only the debugger line should be marked, the asset call and modern syntax should not
    should(await helpersEditor.$$eval('.squiggly-error', (els) => els.length)).be.eql(1)
    should(await readMarkerMessage(helpersEditor)).containEql('(no-debugger)')
    should(errors).be.eql([])
  })

  async function openTemplateHelpers ({ helpers }) {
    const template = await reporter.documentStore.collection('templates').insert({
      name: `lint-test-${Date.now()}`,
      engine: 'none',
      recipe: 'html',
      content: 'hello',
      helpers
    })

    await page.goto(`${baseUrl}/studio/templates/${template.shortid}`, { waitUntil: 'networkidle2' })

    // the template editor shows content first and helpers below it
    await page.waitForFunction(() => document.querySelectorAll('.react-monaco-editor-container .monaco-editor').length >= 2, { timeout: 30000 })

    const editors = await page.$$('.react-monaco-editor-container')

    return editors[1]
  }

  // a plain timeout says little, add what the browser reported while we waited
  async function explainTimeout (promise, waitingFor) {
    try {
      return await promise
    } catch (e) {
      e.message += `\nwhile waiting for ${waitingFor}, browser errors:\n${errors.length ? errors.join('\n') : '(none)'}`
      throw e
    }
  }

  // hover the first squiggle, monaco then shows the marker message in a hover widget.
  async function readMarkerMessage (editorEl) {
    const squiggle = await editorEl.$('.squiggly-error')
    const box = await squiggle.boundingBox()

    await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2))

    const hover = await page.waitForSelector('.monaco-hover .marker.hover-contents', { visible: true, timeout: 10000 })
    const text = await hover.evaluate((el) => el.textContent)

    // move away so the hover does not stay open
    await page.mouse.move(0, 0)

    return text
  }

  async function replaceEditorText (editorEl, text) {
    await editorEl.click('.view-lines')
    await page.keyboard.down(process.platform === 'darwin' ? 'Meta' : 'Control')
    await page.keyboard.press('a')
    await page.keyboard.up(process.platform === 'darwin' ? 'Meta' : 'Control')
    await page.keyboard.press('Backspace')
    // use simple one line text, monaco auto closes brackets and indents new lines
    // so typed text with those would not end the same in the editor
    await page.keyboard.sendCharacter(text)
  }
})

function getFreePort () {
  return new Promise((resolve, reject) => {
    const server = net.createServer()

    server.unref()
    server.on('error', reject)

    server.listen(0, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}
