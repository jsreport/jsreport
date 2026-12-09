const should = require('should')
const jsreport = require('@jsreport/jsreport-core')
const fs = require('fs')
const path = require('path')
const { nodeListToArray, findChildNode } = require('../lib/utils')
const { getDocumentsFromDocxBuf } = require('./utils')

const docxDirPath = path.join(__dirname, './docx')
const outputPath = path.join(__dirname, '../out.docx')

describe('docx remove', () => {
  let reporter

  beforeEach(() => {
    reporter = jsreport({
      store: {
        provider: 'memory'
      }
    })
      .use(require('../')())
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('@jsreport/jsreport-assets')())
      .use(jsreport.tests.listeners())
    return reporter.init()
  })

  afterEach(async () => {
    if (reporter) {
      await reporter.close()
    }
  })

  it('remove - invalid target should throw', async () => {
    const err = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table.docx'))
          }
        }
      },
      data: {
        remove: true,
        target: 'cell'
      }
    }).should.be.rejected()

    should(err.message).containEql('"paragraph", "row", "column", "table"')
  })

  it('remove - default should remove paragraph', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-default.docx'))
          }
        }
      },
      data: {}
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const pEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(pEls.length).be.equal(1)

    should(pEls[0].textContent).be.equal('Another paragraph here')
  })

  it('remove - paragraph', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-paragraph.docx'))
          }
        }
      },
      data: {
        remove: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const pEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(pEls.length).be.equal(1)

    should(pEls[0].textContent).be.equal('Another paragraph here')
  })

  it('remove - keep paragraph', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-paragraph.docx'))
          }
        }
      },
      data: {
        remove: false
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const pEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(pEls.length).be.equal(2)

    should(pEls[0].textContent).be.equal('a paragraph here')
    should(pEls[1].textContent).be.equal('Another paragraph here')
  })

  it('remove - paragraph in table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table-default.docx'))
          }
        }
      },
      data: {
        remove: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    should(rows.length).be.equal(2)

    const paragraphsInFirstRow = rows[0].getElementsByTagName('w:p')

    should(paragraphsInFirstRow.length).be.equal(1)

    should(rows[0].textContent).be.equal('Another paragraph here')
    should(rows[1].textContent).be.equal('Second row')
  })

  it('remove - keep paragraph in table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table-default.docx'))
          }
        }
      },
      data: {
        remove: false
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    should(rows.length).be.equal(2)

    const paragraphsInFirstRow = rows[0].getElementsByTagName('w:p')

    should(paragraphsInFirstRow.length).be.equal(2)

    should(paragraphsInFirstRow[0].textContent).be.equal('a paragraph here')
    should(paragraphsInFirstRow[1].textContent).be.equal('Another paragraph here')

    should(rows[1].textContent).be.equal('Second row')
  })

  it('remove - row in table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table.docx'))
          }
        }
      },
      data: {
        remove: true,
        target: 'row'
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    should(rows.length).be.equal(1)

    const paragraphsInFirstRow = rows[0].getElementsByTagName('w:p')

    should(paragraphsInFirstRow.length).be.equal(1)

    should(paragraphsInFirstRow[0].textContent).be.equal('Second row')
  })

  it('remove - keep row in table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table.docx'))
          }
        }
      },
      data: {
        remove: false,
        target: 'row'
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    should(rows.length).be.equal(2)

    const paragraphsInFirstRow = rows[0].getElementsByTagName('w:p')

    should(paragraphsInFirstRow.length).be.equal(2)

    should(paragraphsInFirstRow[0].textContent).be.equal('a paragraph here')
    should(paragraphsInFirstRow[1].textContent).be.equal('Another paragraph here')

    should(rows[1].textContent).be.equal('Second row')
  })

  it('remove - table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table.docx'))
          }
        }
      },
      data: {
        remove: true,
        target: 'table'
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(0)
  })

  it('remove - keep table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-table.docx'))
          }
        }
      },
      data: {
        remove: false,
        target: 'table'
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    should(rows.length).be.equal(2)

    const paragraphsInFirstRow = rows[0].getElementsByTagName('w:p')

    should(paragraphsInFirstRow.length).be.equal(2)

    should(paragraphsInFirstRow[0].textContent).be.equal('a paragraph here')
    should(paragraphsInFirstRow[1].textContent).be.equal('Another paragraph here')

    should(rows[1].textContent).be.equal('Second row')
  })

  it('remove - column in table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column.docx'))
          }
        }
      },
      data: {
        remove: true,
        products: [
          { name: 'Apple', qty: 1, discount: '10%' },
          { name: 'Orange', qty: 2, discount: '5%' }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    // the width of the removed column is distributed into the remaining columns
    should(gridColWidths).be.eql(['4674', '4676'])

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr')).map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [cellEl.textContent, cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')])
    ))

    should(rows).be.eql([
      [['Name', '4674'], ['Qty', '4676']],
      [['Apple', '4674'], ['1', '4676']],
      [['Orange', '4674'], ['2', '4676']]
    ])

    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })

  it('remove - keep column in table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column.docx'))
          }
        }
      },
      data: {
        remove: false,
        products: [
          { name: 'Apple', qty: 1, discount: '10%' },
          { name: 'Orange', qty: 2, discount: '5%' }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    should(gridColWidths).be.eql(['3116', '3117', '3117'])

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr')).map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [cellEl.textContent, cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')])
    ))

    should(rows).be.eql([
      [['Name', '3116'], ['Qty', '3117'], ['Discount', '3117']],
      [['Apple', '3116'], ['1', '3117'], ['10%', '3117']],
      [['Orange', '3116'], ['2', '3117'], ['5%', '3117']]
    ])

    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })

  it('remove - column in table when call is in loop row', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-middle.docx'))
          }
        }
      },
      data: {
        remove: true,
        products: [
          { name: 'Apple', qty: 1, discount: '10%' },
          { name: 'Orange', qty: 2, discount: '5%' }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    should(gridColWidths).be.eql(['4674', '4676'])

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr')).map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [cellEl.textContent, cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')])
    ))

    should(rows).be.eql([
      [['Name', '4674'], ['Discount', '4676']],
      [['Apple', '4674'], ['10%', '4676']],
      [['Orange', '4674'], ['5%', '4676']]
    ])

    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })

  it('remove - column should remove table when it is the only column', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-single.docx'))
          }
        }
      },
      data: {
        remove: true,
        products: [
          { name: 'Apple', qty: 1, discount: '10%' },
          { name: 'Orange', qty: 2, discount: '5%' }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(0)
    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })

  it('remove - column in table with gridBefore and gridAfter rows', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-grid-before-after.docx'))
          }
        }
      },
      data: {
        remove: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    should(gridColWidths).be.eql(['4674', '4676'])

    const rowEls = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    const rows = rowEls.map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [cellEl.textContent, cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')])
    ))

    // the row that only had a cell in the removed column is removed
    should(rows).be.eql([
      [['Name', '4674'], ['Qty', '4676']],
      [['A0', '4674'], ['A1', '4676']],
      [['C1', '4676']]
    ])

    const rowsGridBeforeAfter = rowEls.map((rowEl) => [
      rowEl.getElementsByTagName('w:gridBefore')[0]?.getAttribute('w:val') ?? '0',
      rowEl.getElementsByTagName('w:gridAfter')[0]?.getAttribute('w:val') ?? '0'
    ])

    should(rowsGridBeforeAfter).be.eql([
      ['0', '0'],
      ['0', '0'],
      ['1', '0']
    ])
  })

  it('remove - column when call is in row with gridBefore', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-grid-before.docx'))
          }
        }
      },
      data: {
        remove: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    should(gridColWidths).be.eql(['4674', '4676'])

    const rowEls = nodeListToArray(tblEls[0].getElementsByTagName('w:tr'))

    const rows = rowEls.map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [cellEl.textContent, cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')])
    ))

    // the call is in the second grid column (gridBefore=1 + first cell), so "Qty" column is removed
    should(rows).be.eql([
      [['Name', '4674'], ['Discount', '4676']],
      [['X2', '4676']],
      [['Y2', '4676']]
    ])

    const rowsGridBeforeAfter = rowEls.map((rowEl) => [
      rowEl.getElementsByTagName('w:gridBefore')[0]?.getAttribute('w:val') ?? '0',
      rowEl.getElementsByTagName('w:gridAfter')[0]?.getAttribute('w:val') ?? '0'
    ])

    should(rowsGridBeforeAfter).be.eql([
      ['0', '0'],
      ['1', '0'],
      ['1', '0']
    ])
  })

  it('remove - column should not modify nested tables and keep pct widths', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-nested.docx'))
          }
        }
      },
      data: {
        remove: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(2)

    const outerTblEl = tblEls.find((el) => el.parentNode.nodeName !== 'w:tc')
    const nestedTblEl = tblEls.find((el) => el !== outerTblEl)

    const outerGridCols = findChildNode('w:gridCol', findChildNode('w:tblGrid', outerTblEl), true)

    should(outerGridCols.length).be.equal(2)

    const outerRows = findChildNode('w:tr', outerTblEl, true)

    should(outerRows.map((rowEl) => findChildNode('w:tc', rowEl, true).length)).be.eql([2, 2])

    // pct widths are not changed
    const headerWidths = findChildNode('w:tc', outerRows[0], true).map((cellEl) => {
      const tcWEl = cellEl.getElementsByTagName('w:tcW')[0]
      return [tcWEl.getAttribute('w:type'), tcWEl.getAttribute('w:w')]
    })

    should(headerWidths).be.eql([['pct', '1666'], ['pct', '1667']])

    // nested table is untouched
    const nestedGridCols = nestedTblEl.getElementsByTagName('w:gridCol')

    should(nestedGridCols.length).be.equal(3)
    should(nestedTblEl.getElementsByTagName('w:tc').length).be.equal(3)
    should(nestedTblEl.textContent).be.equal('N0N1N2')

    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })

  it('remove - multiple columns in same table', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-multiple.docx'))
          }
        }
      },
      data: {
        removeQty: true,
        removeDiscount: true,
        products: [
          { name: 'Apple', qty: 1, discount: '10%' },
          { name: 'Orange', qty: 2, discount: '5%' }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    should(gridColWidths).be.eql(['9350'])

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr')).map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [cellEl.textContent, cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')])
    ))

    should(rows).be.eql([
      [['Name', '9350']],
      [['Apple', '9350']],
      [['Orange', '9350']]
    ])

    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })

  it('remove - column when call is in merged cell should keep the merged cell', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-column-merged-call.docx'))
          }
        }
      },
      data: {
        remove: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const tblEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tblEls.length).be.equal(1)

    const gridColWidths = nodeListToArray(tblEls[0].getElementsByTagName('w:gridCol')).map((el) => el.getAttribute('w:w'))

    should(gridColWidths).be.eql(['4675', '4675'])

    const rows = nodeListToArray(tblEls[0].getElementsByTagName('w:tr')).map((rowEl) => (
      nodeListToArray(rowEl.getElementsByTagName('w:tc')).map((cellEl) => [
        cellEl.textContent,
        cellEl.getElementsByTagName('w:gridSpan')[0]?.getAttribute('w:val') ?? '1',
        cellEl.getElementsByTagName('w:tcW')[0].getAttribute('w:w')
      ])
    ))

    // the column removed is the first grid column the merged cell starts at,
    // the merged cell is kept with its span reduced
    should(rows).be.eql([
      [['Products', '2', '9350']],
      [['Qty', '1', '4675'], ['Discount', '1', '4675']]
    ])

    should(doc.documentElement.toString()).not.containEql('docxRemove')
  })
})
