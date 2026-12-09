/* eslint no-unused-vars: 0 */
function pdfFormField (el) {
  // handlebars
  if (el && el.hash) {
    el = el.hash
  }
  // jsrender
  if (this && this.tagCtx && this.tagCtx.props) {
    el = this.tagCtx.props
  }

  if (el == null || el.type == null || el.name == null || el.width == null || el.height == null) {
    throw new Error('pdfFormField requires name, type, width, height params ')
  }

  if (!el.width.includes('px')) {
    throw new Error('pdfFormField width should be in px')
  }

  el.width = parseInt(el.width.substring(0, el.width.length - 2))

  if (!el.height.includes('px')) {
    throw new Error('pdfFormField height should be in px')
  }

  el.height = parseInt(el.height.substring(0, el.height.length - 2))

  if (el.fontSize != null) {
    if (!el.fontSize.includes('px')) {
      throw new Error('pdfFormField fontSize should be in px')
    }

    el.fontSize = parseInt(el.fontSize.substring(0, el.fontSize.length - 2))
  }

  if (el.items && typeof el.items === 'string') {
    el.items = el.items.split(',')
  }

  if (el.type === 'combo' && el.items == null) {
    throw new Error('pdfFormField with combo type needs requires items attribute')
  }

  if (el.fontFamily != null) {
    const stdFonts = ['Times-Roman', 'Times-Bold', 'Time-Italic', 'Time-BoldItalic', 'Courier', 'Courier-Bold', 'Courier-Oblique', 'Helvetica', 'Helvetica-Bold',
      'Helvetica-Oblique', 'Helvetica-BoldOblique', 'Symbol', 'ZapfDingbats', 'Courier-BoldOblique']

    if (!stdFonts.includes(el.fontFamily)) {
      throw new Error('pdfFormField supports only pdf base 14 fonts in fontFamily attribute.')
    }
  }

  const params = JSON.stringify(el)
  const value = Buffer.from(params).toString('base64')

  return `<span class='jsreport-pdf-utils-form-element jsreport-pdf-utils-hidden-element' style='font-family: Helvetica;display: inline-block;vertical-align:middle;text-transform:none;font-size:1.1px;width: ${el.width}px; height: ${el.height}px'>form@@@${value}@@@</span>`
}

function pdfCreatePagesGroup (groupId) {
  return pdfPageMarker('group', 'pdfCreatePagesGroup', groupId, this)
}

function pdfAddPageItem (item) {
  return pdfPageMarker('item', 'pdfAddPageItem', item, this)
}

const pdfPageMarker = (type, helperName, input, context) => {
  const fields = context?.tagCtx?.props || input?.hash

  if (fields) {
    const descriptors = Object.getOwnPropertyDescriptors(fields)
    const pending = []

    for (const descriptor of Object.values(descriptors)) {
      if (!descriptor.enumerable) {
        continue
      }

      const result = getAsyncValue(descriptor.value)
      if (result != null) {
        pending.push(result.then((value) => { descriptor.value = value }))
      }
    }

    return pending.length === 0
      ? render(fields)
      : Promise.all(pending).then(() => render(Object.create(Object.getPrototypeOf(fields), descriptors)))
  }

  const pending = getAsyncValue(input)
  return pending == null ? render(input) : pending.then(render)

  function getAsyncValue (value) {
    if (value instanceof Promise) {
      return value
    }

    if (typeof value === 'string' && value.startsWith('{#asyncHelperResult ')) {
      const { waitForAsyncHelper } = require('jsreport-proxy').templatingEngines
      if (waitForAsyncHelper.supportsOnlyIfPending) {
        return waitForAsyncHelper(value, { onlyIfPending: true })
      }
    }
  }

  function render (value) {
    if (value == null) {
      const err = new Error(`"${helperName}" was called with undefined parameter. One parameter was expected.`)
      err.stack = null
      throw err
    }

    const json = JSON.stringify(value)
    const encoded = Buffer.from(json).toString('base64')
    console.log(`Pdf utils adding ${type} field, value: ${json}`)
    // Keep markers out of flexbox layout.
    return `<span class='jsreport-pdf-utils-page-${type} jsreport-pdf-utils-hidden-element' style='font-family: Helvetica;position:absolute;text-transform: none;opacity: 0.01;font-size:1.1px'>${type}@@@${encoded}@@@</span>`
  }
}

function pdfDest (id) {
  return `<span class='jsreport-pdf-utils-dest jsreport-pdf-utils-hidden-element' style='font-family: Helvetica;position:absolute;text-transform: none;opacity: 0.01;font-size:1.1px'>dest@@@${id}@@@</span>`
}
