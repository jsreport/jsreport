const should = require('should')
const jsreport = require('@jsreport/jsreport-core')
const fs = require('fs')
const path = require('path')
const { DOMParser } = require('@xmldom/xmldom')
const { decompress } = require('@jsreport/office')
const { nodeListToArray, getDimension, getSectionEl, findChildNode } = require('../lib/utils')
const { getDocumentsFromDocxBuf } = require('./utils')
const WordExtractor = require('word-extractor')
const extractor = new WordExtractor()

const docxDirPath = path.join(__dirname, './docx')
const dataDirPath = path.join(__dirname, './data')
const outputPath = path.join(__dirname, '../out.docx')

describe('docx', () => {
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

  it('variable-replace', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('variable-replace-multi', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace-multi.docx')
            )
          }
        }
      },
      data: {
        name: 'John',
        lastname: 'Wick'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const doc = await extractor.extract(result.content)
    doc.getBody().replace(/\n/g, ' ').should.containEql(
      'Hello world John developer Another lines John developer with Wick as lastname'
    )
  })

  it('variable-replace-syntax-error', () => {
    const prom = reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace-syntax-error.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    return Promise.all([
      should(prom).be.rejectedWith(/Parse error/i),
      // this text that error contains proper location of syntax error
      should(prom).be.rejectedWith(/<w:t>{{<\/w:t>/)
    ])
  })

  it('syntax error should decorate the error with text in document that may contain the syntax error', () => {
    const prom = reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'template-with-syntax-error.docx')
            )
          }
        }
      },
      data: {}
    })

    return Promise.all([
      should(prom).be.rejectedWith(/xml file: word\/document\.xml/i),
      should(prom).be.rejectedWith(/The docx template contains an invalid handlebars syntax/),
      should(prom).be.rejectedWith(/Locate the text "{{#each items}}{{name}}"/)
    ])
  })

  it('syntax error should decorate the error with text in header that may contain the syntax error', () => {
    const prom = reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'template-with-syntax-error-in-header.docx')
            )
          }
        }
      },
      data: {}
    })

    return Promise.all([
      should(prom).be.rejectedWith(/xml file: word\/header2\.xml/i),
      should(prom).be.rejectedWith(/The docx template contains an invalid handlebars syntax/),
      should(prom).be.rejectedWith(/Locate the text "{{#each items}}{{name}}"/)
    ])
  })

  it('syntax error should decorate the error with text in footer that may contain the syntax error', () => {
    const prom = reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'template-with-syntax-error-in-footer.docx')
            )
          }
        }
      },
      data: {}
    })

    return Promise.all([
      should(prom).be.rejectedWith(/xml file: word\/footer2\.xml/i),
      should(prom).be.rejectedWith(/The docx template contains an invalid handlebars syntax/),
      should(prom).be.rejectedWith(/Locate the text "{{#each items}}{{name}}"/)
    ])
  })

  it('handlebars-partials', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        helpers: `
          const h = require('handlebars')

          h.registerPartial('test', '{{name}}')
        `,
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'partial.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('condition-with-helper-call', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'condition-with-helper-call.docx')
            )
          }
        },
        helpers: `
          function moreThan2(users) {
            return users.length > 2
          }
        `
      },
      data: {
        users: [1, 2, 3]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const doc = await extractor.extract(result.content)
    doc.getBody().should.containEql('More than 2 users')
  })

  it('condition with docProps/thumbnail.jpeg in docx', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'condition.docx'))
          }
        },
        helpers: `
          function moreThan2(users) {
            return users.length > 2
          }
        `
      },
      data: {
        users: [1, 2, 3]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const doc = await extractor.extract(result.content)
    doc.getBody().should.containEql('More than 2 users')
  })

  for (const [label, item, expectedTexts] of [
    ['true', { field25: 'value25' }, ['Start', 'Conditional text', 'End']],
    ['false', { field25: 'other' }, ['Start', 'End']]
  ]) {
    it(`condition with a long helper call (${label})`, async () => {
      const result = await reporter.render({
        template: {
          engine: 'handlebars',
          recipe: 'docx',
          docx: {
            templateAsset: {
              content: fs.readFileSync(path.join(docxDirPath, 'condition-long-block-helper-call.docx'))
            }
          },
          helpers: `
            function eq (a, b) { return a === b }
            function or (...args) { return args.slice(0, -1).some(Boolean) }
          `
        },
        data: {
          item
        }
      })

      fs.writeFileSync(outputPath, result.content)

      const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
      const paragraphTexts = nodeListToArray(doc.getElementsByTagName('w:p')).map((p) => p.textContent)

      paragraphTexts.should.be.eql(expectedTexts)
    })
  }

  it('work normally with NUL character (should remove it)', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            )
          }
        }
      },
      data: {
        name: 'John\u0000'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('work normally with VERTICAL TAB character (should remove it)', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            )
          }
        }
      },
      data: {
        name: 'John\u000b'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('invoice', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'invoice.docx'))
          }
        }
      },
      data: {
        invoiceNumber: 'T-123',
        company: {
          address: 'Prague 345',
          email: 'foo',
          phone: 'phone'
        },
        total: 1000,
        date: 'dddd',
        items: [
          {
            product: {
              name: 'jsreport',
              price: 11
            },
            quantity: 10,
            cost: 20
          }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const doc = await extractor.extract(result.content)
    const text = doc.getBody()
    text.should.containEql('T-123')
    text.should.containEql('jsreport')
    text.should.containEql('Prague 345')
  })

  it('endnote', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'end-note.docx'))
          }
        }
      },
      data: {
        value: 'endnotevalue'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const doc = await extractor.extract(result.content)
    const text = doc.getEndnotes()
    text.should.containEql('endnotevalue')
  })

  it('footnote', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'foot-note.docx'))
          }
        }
      },
      data: {
        value: 'footnotevalue'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const doc = await extractor.extract(result.content)
    const text = doc.getFootnotes()
    text.should.containEql('footnotevalue')
  })

  it('link', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'link.docx'))
          }
        }
      },
      data: {
        url: 'https://jsreport.net'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('website')

    const files = await decompress()(result.content)
    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )
    const hyperlink = doc.getElementsByTagName('w:hyperlink')[0]
    const docRels = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/_rels/document.xml.rels').data.toString()
    )
    const rels = nodeListToArray(docRels.getElementsByTagName('Relationship'))

    rels
      .find(node => node.getAttribute('Id') === hyperlink.getAttribute('r:id'))
      .getAttribute('Target')
      .should.be.eql('https://jsreport.net')
  })

  it('link in header', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'link-header.docx'))
          }
        }
      },
      data: {
        linkText: 'jsreport',
        linkUrl: 'https://jsreport.net'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getHeaders()
    text.should.containEql('jsreport')

    const files = await decompress()(result.content)
    const header = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/header1.xml').data.toString()
    )
    const hyperlink = header.getElementsByTagName('w:hyperlink')[0]
    const headerRels = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/_rels/header1.xml.rels').data.toString()
    )
    const rels = nodeListToArray(
      headerRels.getElementsByTagName('Relationship')
    )

    rels
      .find(node => node.getAttribute('Id') === hyperlink.getAttribute('r:id'))
      .getAttribute('Target')
      .should.be.eql('https://jsreport.net')
  })

  it('link in footer', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'link-footer.docx'))
          }
        }
      },
      data: {
        linkText: 'jsreport',
        linkUrl: 'https://jsreport.net'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getFooters()
    text.should.containEql('jsreport')

    const files = await decompress()(result.content)
    const footer = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/footer1.xml').data.toString()
    )
    const hyperlink = footer.getElementsByTagName('w:hyperlink')[0]
    const footerRels = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/_rels/footer1.xml.rels').data.toString()
    )
    const rels = nodeListToArray(
      footerRels.getElementsByTagName('Relationship')
    )

    rels
      .find(node => node.getAttribute('Id') === hyperlink.getAttribute('r:id'))
      .getAttribute('Target')
      .should.be.eql('https://jsreport.net')
  })

  it('link in header, footer', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'link-header-footer.docx')
            )
          }
        }
      },
      data: {
        linkText: 'jsreport',
        linkUrl: 'https://jsreport.net',
        linkText2: 'github',
        linkUrl2: 'https://github.com'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getHeaders()
    text.should.containEql('jsreport')

    const files = await decompress()(result.content)
    const header = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/header2.xml').data.toString()
    )
    const footer = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/footer2.xml').data.toString()
    )
    const headerHyperlink = header.getElementsByTagName('w:hyperlink')[0]
    const footerHyperlink = footer.getElementsByTagName('w:hyperlink')[0]
    const headerRels = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/_rels/header2.xml.rels').data.toString()
    )
    const footerRels = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/_rels/footer2.xml.rels').data.toString()
    )
    const rels = nodeListToArray(
      headerRels.getElementsByTagName('Relationship')
    )
    const rels2 = nodeListToArray(
      footerRels.getElementsByTagName('Relationship')
    )

    rels
      .find(
        node => node.getAttribute('Id') === headerHyperlink.getAttribute('r:id')
      )
      .getAttribute('Target')
      .should.be.eql('https://jsreport.net')
    rels2
      .find(
        node => node.getAttribute('Id') === footerHyperlink.getAttribute('r:id')
      )
      .getAttribute('Target')
      .should.be.eql('https://github.com')
  })

  it('link to bookmark should not break', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'link-to-bookmark.docx'))
          }
        }
      },
      data: {
        acn: '2222222',
        companyName: 'Demo'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    const parts = text.split('\n').filter((t) => t)

    const tocStartIndex = parts.findIndex((p) => p === 'Contents')
    const tocItems = parts.slice(tocStartIndex + 1, tocStartIndex + 6)

    should(tocItems.length).be.eql(5)

    should(tocItems[0]).containEql('1\tPreliminary\t1')
    should(tocItems[1]).containEql('1.1\tName of the Company\t1')
    should(tocItems[2]).containEql('1.2\tType of Company\t1')
    should(tocItems[3]).containEql('1.3\tLimited liability of Members\t1')
    should(tocItems[4]).containEql('1.4\tThe Guarantee \t1')
  })

  it('list', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'list.docx'))
          }
        }
      },
      data: {
        people: [
          {
            name: 'Jan'
          },
          {
            name: 'Boris'
          },
          {
            name: 'Pavel'
          }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Jan')
    text.should.containEql('Boris')
  })

  it('list and links', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'list-and-links.docx')
            )
          }
        }
      },
      data: {
        items: [
          {
            text: 'jsreport',
            address: 'https://jsreport.net'
          },
          {
            text: 'github',
            address: 'https://github.com'
          }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()

    text.should.containEql('jsreport')
    text.should.containEql('github')
  })

  it('list and endnotes', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'list-and-endnotes.docx')
            )
          }
        }
      },
      data: {
        items: [
          {
            name: '1',
            note: '1n'
          },
          {
            name: '2',
            note: '2n'
          }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getEndnotes()

    text.should.containEql('note 1n')
    text.should.containEql('note 2n')
  })

  it('list and footnotes', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'list-and-footnotes.docx')
            )
          }
        }
      },
      data: {
        items: [
          {
            name: '1',
            note: '1n'
          },
          {
            name: '2',
            note: '2n'
          }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getFootnotes()

    text.should.containEql('note 1n')
    text.should.containEql('note 2n')
  })

  it('list nested', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'list-nested.docx'))
          }
        }
      },
      data: {
        items: [{
          name: 'Boris',
          items: [{
            name: 'item1'
          }, {
            name: 'item2'
          }]
        }, {
          name: 'Junior',
          items: [{
            name: 'item3'
          }, {
            name: 'item4'
          }]
        }, {
          name: 'Jan',
          items: [{
            name: 'item5'
          }, {
            name: 'item6'
          }]
        }]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const text = (await extractor.extract(result.content)).getBody()

    text.should.containEql('Boris')
    text.should.containEql('Junior')
    text.should.containEql('Jan')
    text.should.containEql('item1')
    text.should.containEql('item2')
    text.should.containEql('item3')
    text.should.containEql('item4')
    text.should.containEql('item5')
    text.should.containEql('item6')
  })

  it('variable-replace-and-list-after', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace-and-list-after.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody().replace(/\n/g, ' ')
    text.should.containEql(
      'This is a test John here we go Test 1 Test 2 Test 3'
    )
  })

  it('variable-replace-and-list-after2', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace-and-list-after2.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody().replace(/\n/g, ' ')
    text.should.containEql(
      'This is a test John here we go Test 1 Test 2 Test 3 This is another test John can you see me here'
    )
  })

  it('variable-replace-and-list-after-syntax-error', async () => {
    const prom = reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(
                docxDirPath,
                'variable-replace-and-list-after-syntax-error.docx'
              )
            )
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    return Promise.all([
      should(prom).be.rejectedWith(/Parse error/i),
      // this text that error contains proper location of syntax error
      should(prom).be.rejectedWith(/<w:t>{{<\/w:t>/)
    ])
  })

  it('loop', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'loop.docx'))
          }
        }
      },
      data: {
        chapters: [
          {
            title: 'Chapter 1',
            text: 'This is the first chapter'
          },
          {
            title: 'Chapter 2',
            text: 'This is the second chapter'
          }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Chapter 1')
    text.should.containEql('This is the first chapter')
    text.should.containEql('Chapter 2')
    text.should.containEql('This is the second chapter')
  })

  it('loop in paragraph with line break', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'loop-inline-with-break.docx'))
          }
        }
      },
      data: {
        items: [{ name: 'one' }, { name: 'two' }, { name: 'three' }]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => n.nodeName === 'w:t' || n.nodeName === 'w:br').map((n) => n.nodeName === 'w:br' ? '<br>' : n.textContent)
    )).filter((c) => c !== '').join('')

    // line break in its own run, only between the items
    getContent(paragraphEls[0]).should.be.eql('one<br>two<br>three')
    // line break in its own run, after each item. {{/each}} is in its own last line,
    // the line break that creates that line is removed with it
    getContent(paragraphEls[1]).should.be.eql('one<br>two<br>three')
    // line break in the same run
    getContent(paragraphEls[2]).should.be.eql('one<br>two<br>three')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('block helper call with line break in the same run', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'block-helper-with-break-in-run.docx'))
          }
        }
      },
      data: {
        show: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => n.nodeName === 'w:t' || n.nodeName === 'w:br').map((n) => n.nodeName === 'w:br' ? '<br>' : n.textContent)
    )).filter((c) => c !== '').join('')

    paragraphEls.length.should.be.eql(1)
    // before<br>{{#if show}}text{{/if}}, the line break is in the same run of {{#if show}}.
    // the block helper is not alone in its line (text is there), so the line break is preserved
    getContent(paragraphEls[0]).should.be.eql('before<br>text')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('loop in paragraph with block helpers in their own lines', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'loop-block-tags-own-line.docx'))
          }
        }
      },
      data: {
        items: [{ name: 'one' }, { name: 'two' }, { name: 'three' }]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => n.nodeName === 'w:t' || n.nodeName === 'w:br').map((n) => n.nodeName === 'w:br' ? '<br>' : n.textContent)
    )).filter((c) => c !== '').join('')

    paragraphEls.length.should.be.eql(4)
    // {{#each items}}<br>{{name}}<br>{{/each}}
    getContent(paragraphEls[0]).should.be.eql('one<br>two<br>three')
    // {{#each items}}<br>{{name}}<br>{{/each}}<br>after
    getContent(paragraphEls[1]).should.be.eql('one<br>two<br>three<br>after')
    // before<br>{{#each items}}<br>{{name}}<br>{{/each}}
    getContent(paragraphEls[2]).should.be.eql('before<br>one<br>two<br>three')
    // before<br>{{#if missing}}<br>hidden<br>{{/if}}
    getContent(paragraphEls[3]).should.be.eql('before')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('block helper in line with other content than runs', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'block-helper-line-with-other-content.docx'))
          }
        }
      },
      data: {
        show: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => n.nodeName === 'w:t' || n.nodeName === 'w:br').map((n) => n.nodeName === 'w:br' ? '<br>' : n.textContent)
    )).filter((c) => c !== '').join('')

    paragraphEls.length.should.be.eql(4)
    // {{#if show}}intro<br><hyperlink>{{/if}}, the hyperlink is in the line of {{/if}}
    getContent(paragraphEls[0]).should.be.eql('intro<br>link')
    // {{#if show}}<hyperlink><br>text{{/if}}, the hyperlink is in the line of {{#if}}
    getContent(paragraphEls[1]).should.be.eql('link<br>text')
    // {{#if show}}<bookmark><br>text{{/if}}, the bookmark is not content
    getContent(paragraphEls[2]).should.be.eql('text')
    paragraphEls[2].getElementsByTagName('w:bookmarkStart').length.should.be.eql(1)
    // intro<br><proofErr>{{#if show}}{{/if}}, the proofErr is not content
    getContent(paragraphEls[3]).should.be.eql('intro')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('block helper with line breaks in the same run after it', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'block-helper-line-breaks-in-same-run.docx'))
          }
        }
      },
      data: {
        show: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => n.nodeName === 'w:t' || n.nodeName === 'w:br').map((n) => n.nodeName === 'w:br' ? '<br>' : n.textContent)
    )).filter((c) => c !== '').join('')

    paragraphEls.length.should.be.eql(4)
    // {{#if show}}<run: br, text, br, more>{{/if}}, only the new line of {{#if}} is removed
    getContent(paragraphEls[0]).should.be.eql('text<br>more')
    // {{#if show}}<run: text, br, more>{{/if}}, the text is in the line of {{#if}}
    getContent(paragraphEls[1]).should.be.eql('text<br>more')
    // {{#if show}}<run: br, br, text>{{/if}}
    getContent(paragraphEls[2]).should.be.eql('<br>text')
    // {{#if show}}<run: br, br, br, text>{{/if}}
    getContent(paragraphEls[3]).should.be.eql('<br><br>text')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('block helper with different types of line breaks', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'block-helper-new-line-types.docx'))
          }
        }
      },
      data: {
        show: true
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => ['w:t', 'w:br', 'w:cr'].includes(n.nodeName)).map((n) => {
        if (n.nodeName === 'w:t') {
          return n.textContent
        }

        if (n.nodeName === 'w:cr') {
          return '<cr>'
        }

        return n.getAttribute('w:type') !== '' ? `<br:${n.getAttribute('w:type')}>` : '<br>'
      })
    )).filter((c) => c !== '').join('')

    paragraphEls.length.should.be.eql(6)
    // {{#if show}}<run: br, br>text{{/if}}, the second new line is an empty line of the user
    getContent(paragraphEls[0]).should.be.eql('<br>text')
    // {{#if show}}<run: br, column break>text{{/if}}, the column break is not a new line
    getContent(paragraphEls[1]).should.be.eql('<br:column>text')
    // {{#if show}}<run: textWrapping break>text{{/if}}
    getContent(paragraphEls[2]).should.be.eql('text')
    // {{#if show}}<run: cr>text{{/if}}
    getContent(paragraphEls[3]).should.be.eql('text')
    // {{#if show}}intro<run: textWrapping break>{{/if}}
    getContent(paragraphEls[4]).should.be.eql('intro')
    // {{#if show}}intro<run: cr>{{/if}}
    getContent(paragraphEls[5]).should.be.eql('intro')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('block helper with its lines in the same run of other content', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'block-helper-lines-in-same-run.docx'))
          }
        }
      },
      data: {
        show: true,
        items: [{ name: 'one' }, { name: 'two' }, { name: 'three' }]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    const getContent = (pEl) => nodeListToArray(pEl.getElementsByTagName('w:r')).flatMap((rEl) => (
      nodeListToArray(rEl.childNodes).filter((n) => n.nodeName === 'w:t' || n.nodeName === 'w:br').map((n) => n.nodeName === 'w:br' ? '<br>' : n.textContent)
    )).filter((c) => c !== '').join('')

    // all the content of each paragraph is in a single run
    paragraphEls.length.should.be.eql(5)
    // {{#each items}}{{name}}<br>{{/each}}
    getContent(paragraphEls[0]).should.be.eql('one<br>two<br>three')
    // {{#if show}}<br>text<br>{{/if}}
    getContent(paragraphEls[1]).should.be.eql('text')
    // {{#each items}}<br>{{name}}<br>{{/each}}
    getContent(paragraphEls[2]).should.be.eql('one<br>two<br>three')
    // intro<br>{{#if show}}<br>text<br>{{/if}}
    getContent(paragraphEls[3]).should.be.eql('intro<br>text')
    // {{#if show}}<br>text<br>{{/if}}<br>after
    getContent(paragraphEls[4]).should.be.eql('text<br>after')

    const blockHelperAttrs = nodeListToArray(doc.getElementsByTagName('w:t')).filter((tEl) => tEl.hasAttribute('__block_helper__'))
    blockHelperAttrs.length.should.be.eql(0)
  })

  it('loop access to root data', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'loop-root-data.docx'))
          }
        }
      },
      data: {
        organization: {
          name: 'Pet owners'
        },
        members: ['Laura', 'Joe', 'Allan']
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Laura is a member')
    text.should.containEql('Joe is a member')
    text.should.containEql('Allan is a member')
    text.should.containEql('of Pet owners')
  })

  it('tables with html calls in cells', async () => {
    const templateBuf = fs.readFileSync(path.join(docxDirPath, 'tables-and-html-calls-in-cells.docx'))

    const dataItems = [
      {
        html1: ' item 0_1',
        html2: ' item 0_2'
      },
      {
        html1: ' item 1_1',
        html2: ' item 1_2'
      },
      {
        html1: ' item 2_1',
        html2: ' item 2_2'
      },
      {
        html1: ' item 3_1',
        html2: ' item 3_2'
      },
      {
        html1: ' item 4_1',
        html2: ' item 4_2'
      },
      {
        html1: ' item 5_1',
        html2: ' item 5_2'
      }
    ]

    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: templateBuf
          }
        }
      },
      data: {
        items: dataItems
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'], { strict: true })
    const tableEls = nodeListToArray(doc.getElementsByTagName('w:tbl'))

    should(tableEls.length).be.eql(3)

    for (const tableEl of tableEls) {
      const gridColEls = nodeListToArray(tableEl.getElementsByTagName('w:gridCol'))

      should(gridColEls.length).be.eql(2)

      for (const gridColEl of gridColEls) {
        should(getDimension(gridColEl.getAttribute('w:w'), { defaultUnit: 'dxa' })?.value).be.Number()
      }

      const rowEls = nodeListToArray(tableEl.getElementsByTagName('w:tr'))

      should(rowEls.length).be.eql(dataItems.length)

      for (const rowEl of rowEls) {
        const cellEls = nodeListToArray(rowEl.getElementsByTagName('w:tc'))

        should(cellEls.length).be.eql(2)

        for (const [, cellEl] of cellEls.entries()) {
          const cellPrEl = nodeListToArray(cellEl.childNodes).find((node) => node.nodeName === 'w:tcPr')
          const cellWidthEl = nodeListToArray(cellPrEl.childNodes).find((node) => node.nodeName === 'w:tcW')

          should(getDimension(cellWidthEl.getAttribute('w:w'), { defaultUnit: 'dxa' })?.value).be.Number()
          should(cellWidthEl.getAttribute('w:type')).be.eql('dxa')
        }
      }
    }
  })

  it('complex', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'complex.docx'))
          }
        },
        helpers: `
          function customHelper(options) {
            return options.fn(this)
          }
        `
      },
      data: {
        name: 'Jan Blaha',
        email: 'jan.blaha@jsreport.net',
        phone: '+420777271254',
        description: `I am software developer, software architect and consultant with over 8 years of professional
        experience working on projects for cross domain market leaders. My experience covers custom
        projects for big costumers in the banking or electricity domain as well as cloud based SaaS startups.`,
        experiences: [
          {
            title: '.NET Developer',
            company: 'Unicorn',
            from: '1.1.2010',
            to: '15.5.2012'
          },
          {
            title: 'Solution Architect',
            company: 'Simplias',
            from: '15.5.2012',
            to: 'now'
          }
        ],
        skills: [
          {
            title: 'The worst developer ever'
          },
          {
            title: 'Don\'t need to write semicolons'
          }
        ],
        printFooter: true
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Jan Blaha')
  })

  it('complex with conditional content', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'complex-with-conditionals.docx'))
          }
        },
        helpers: `
          function eq (val, val2, options) {
            const isEqual = val === val2

            if (isEqual) {
              return options.fn(this)
            }

            return ''
          }
        `
      },
      data: fs.readFileSync(path.join(dataDirPath, 'complex-with-conditionals.json')).toString()
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    should(text).containEql('TESTING XPA')
  })

  it('should not duplicate drawing object id in loop', async () => {
    // drawing object should not contain duplicated id, otherwhise it produce a warning in ms word
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'dw-object-loop-id.docx'))
          }
        }
      },
      data: {
        items: [1, 2, 3]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const drawingEls = nodeListToArray(doc.getElementsByTagName('w:drawing'))
    const baseId = 12

    drawingEls.forEach((drawingEl, idx) => {
      const docPrEl = nodeListToArray(drawingEl.firstChild.childNodes).find((el) => el.nodeName === 'wp:docPr')
      parseInt(docPrEl.getAttribute('id'), 10).should.be.eql(baseId + idx)
    })
  })

  it('accept buffer as base64 string by default', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            ).toString('base64')
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('accept buffer as string with explicit encoding', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            ).toString('binary'),
            encoding: 'binary'
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('throw clear error when template fails to be parsed as docx', async () => {
    return reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            ).toString('utf8'),
            encoding: 'utf8'
          }
        }
      },
      data: {
        name: 'John'
      }
    }).should.be.rejectedWith(/Failed to parse docx template input/i)
  })

  it('should be able to reference stored asset', async () => {
    await reporter.documentStore.collection('assets').insert({
      name: 'variable-replace.docx',
      shortid: 'template',
      content: fs.readFileSync(path.join(docxDirPath, 'variable-replace.docx'))
    })
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAssetShortid: 'template'
        }
      },
      data: {
        name: 'John'
      }
    })

    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Hello world John')
  })

  it('preview request should return html', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      },
      options: {
        preview: true
      }
    })

    result.content.toString().should.containEql('iframe')
  })

  it('text nodes with xml:space="preserve" should continue to exists when needed', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'preserve-space.docx'))
          }
        }
      },
      data: {
        title: 'My Table',
        rowsItems: [
          ['Jan', 'jan.blaha@foo.com'],
          ['Boris', 'boris@foo.met'],
          ['Pavel', 'pavel@foo.met']
        ],
        columnsItems: ['Name', 'Email']
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('My Table - Name')
    text.should.containEql('My Table - Email')
    text.should.containEql('My Table - Jan')
    text.should.containEql('My Table - jan.blaha@foo.com')
    text.should.containEql('My Table - Boris')
    text.should.containEql('My Table - boris@foo.met')
    text.should.containEql('My Table - Pavel')
    text.should.containEql('My Table - pavel@foo.met')

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const textElements = nodeListToArray(doc.getElementsByTagName('w:t')).filter((node) => {
      return node.textContent === 'My Table - '
    })

    should(textElements.length).be.eql(8)

    textElements.forEach((node) => {
      node.getAttribute('xml:space').should.be.eql('preserve')
    })
  })

  it('remove nodes that were just containing block helper definition calls', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-block.docx'))
          }
        }
      },
      data: {
        title: 'My Table',
        rowsItems: [
          ['Jan', 'jan.blaha@foo.com'],
          ['Boris', 'boris@foo.met'],
          ['Pavel', 'pavel@foo.met']
        ],
        columnsItems: ['Name', 'Email']
      }
    })

    fs.writeFileSync(outputPath, result.content)
    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('My Table - Name')
    text.should.containEql('My Table - Email')
    text.should.containEql('My Table - Jan')
    text.should.containEql('My Table - jan.blaha@foo.com')
    text.should.containEql('My Table - Boris')
    text.should.containEql('My Table - boris@foo.met')
    text.should.containEql('My Table - Pavel')
    text.should.containEql('My Table - pavel@foo.met')

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const textElements = nodeListToArray(doc.getElementsByTagName('w:t')).filter((node) => {
      return node.textContent === 'My Table - '
    })

    should(textElements.length).be.eql(8)

    textElements.should.matchEach((tNode) => {
      const rNode = tNode.parentNode
      const pNode = rNode.parentNode

      let previousNode = rNode.previousSibling
      let previousRNode

      while (previousNode != null) {
        if (previousNode.nodeName === 'w:r') {
          previousRNode = previousNode
          break
        }

        previousNode = previousNode.previousSibling
      }

      if (previousRNode != null) {
        throw new Error('there should be no previous w:r node in the table cell')
      }

      let nextNode = pNode.nextSibling
      let nextPNode

      while (nextNode != null) {
        if (nextNode.nodeName === 'w:p') {
          nextPNode = nextNode
          break
        }

        nextNode = nextNode.nextSibling
      }

      if (nextPNode != null) {
        throw new Error('there should be no next w:p node in the table cell')
      }
    })
  })

  it('remove nodes that were just containing block helper definition calls (start block and end block on the same line)', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-block-start-end-on-same-line.docx'))
          }
        }
      },
      data: {}
    })

    fs.writeFileSync(outputPath, result.content)

    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('test')

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(paragraphEls.length).be.eql(1)
  })

  it('remove nodes that were just containing block helper definition calls (end block and start block on the same line)', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'remove-block-end-start-on-same-line.docx'))
          }
        }
      },
      data: {
        location: {},
        attachments: [{
          name: 'a'
        }, {
          name: 'b'
        }]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const text = (await extractor.extract(result.content)).getBody()
    text.should.containEql('Some attachments')

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(paragraphEls.length).be.eql(1)
  })

  it('shape with textbox enclosed in if block', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'shape-in-if.docx'))
          }
        }
      },
      data: {
        key: 'value'
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const graphicDataElements = nodeListToArray(doc.getElementsByTagName('a:graphicData'))
    graphicDataElements.length.should.be.eql(1)
    should(graphicDataElements[0].parentNode.nodeName).be.eql('a:graphic')

    const textElements = nodeListToArray(doc.getElementsByTagName('w:t'))
    textElements.length.should.be.eql(2)
    should(textElements[0].textContent).be.eql('value')
  })

  it('section break should work ok when conditional content is there or removed', async () => {
    let result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'section-break-preserve-with-conditional-content.docx'))
          }
        }
      },
      data: { hasCategories: false }
    })

    fs.writeFileSync(outputPath, result.content)

    let files = await decompress()(result.content)

    let doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    let paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(paragraphEls.length).be.eql(7)

    let sectionPrEls = nodeListToArray(doc.getElementsByTagName('w:sectPr'))

    should(sectionPrEls.length).be.eql(2)

    let bodyChildEls = nodeListToArray(doc.getElementsByTagName('w:body')[0].childNodes)

    for (const [index, childEl] of bodyChildEls.entries()) {
      switch (index) {
        case 0: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page1')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 1: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('')

          const breakEl = childEl.getElementsByTagName('w:br')[0]

          should(breakEl).be.ok()

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 2: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page2')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 3: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('')

          const breakEl = childEl.getElementsByTagName('w:br')[0]

          should(breakEl).be.ok()

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 4: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page3')

          const sectionPrEl = getSectionEl(childEl)

          should(childEl.getElementsByTagName('w:sectPr')[0] === sectionPrEl).be.True()

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 5: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page4')

          const breakEl = childEl.getElementsByTagName('w:br')[0]

          should(breakEl).be.ok()

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 6: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page5')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 7: {
          should(childEl.nodeName).be.eql('w:sectPr')

          should(findChildNode('w:pgSz', childEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', childEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        default:
          throw new Error(`Unexpected child element "${childEl.nodeName}" at index ${index}`)
      }
    }

    result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'section-break-preserve-with-conditional-content.docx'))
          }
        }
      },
      data: { hasCategories: true }
    })

    fs.writeFileSync(outputPath, result.content)

    files = await decompress()(result.content)

    doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(paragraphEls.length).be.eql(9)

    sectionPrEls = nodeListToArray(doc.getElementsByTagName('w:sectPr'))

    should(sectionPrEls.length).be.eql(3)

    bodyChildEls = nodeListToArray(doc.getElementsByTagName('w:body')[0].childNodes)

    for (const [index, childEl] of bodyChildEls.entries()) {
      switch (index) {
        case 0: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page1')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 1: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('')

          const breakEl = childEl.getElementsByTagName('w:br')[0]

          should(breakEl).be.ok()

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 2: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page2')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 3: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('')

          const breakEl = childEl.getElementsByTagName('w:br')[0]

          should(breakEl).be.ok()

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 4: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page3')

          const sectionPrEl = getSectionEl(childEl)

          should(childEl.getElementsByTagName('w:sectPr')[0] === sectionPrEl).be.True()

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 5: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page4')

          const breakEl = childEl.getElementsByTagName('w:br')[0]

          should(breakEl).be.ok()

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 6: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page5')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 7: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page6')

          const sectionPrEl = getSectionEl(childEl)

          should(childEl.getElementsByTagName('w:sectPr')[0] === sectionPrEl).be.True()

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 8: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Page7')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('15840')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:orient')).be.eql('landscape')
          break
        }
        case 9: {
          should(childEl.nodeName).be.eql('w:sectPr')

          should(findChildNode('w:pgSz', childEl).getAttribute('w:w')).be.eql('15840')
          should(findChildNode('w:pgSz', childEl).getAttribute('w:h')).be.eql('12240')
          should(findChildNode('w:pgSz', childEl).getAttribute('w:orient')).be.eql('landscape')
          break
        }
        default:
          throw new Error(`Unexpected child element "${childEl.nodeName}" at index ${index}`)
      }
    }
  })

  it('continuous section should be preserved when conditional content is removed', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'continuous-section-preserve-with-conditional-content.docx'))
          }
        }
      },
      data: {}
    })

    fs.writeFileSync(outputPath, result.content)

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(paragraphEls.length).be.eql(3)

    const bodyChildEls = nodeListToArray(doc.getElementsByTagName('w:body')[0].childNodes)

    for (const [index, childEl] of bodyChildEls.entries()) {
      switch (index) {
        case 0: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Landscape')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:orient')).be.eql('landscape')
          break
        }
        case 1: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('')

          const sectionPrEl = getSectionEl(childEl)

          should(childEl.getElementsByTagName('w:sectPr')[0] === sectionPrEl).be.True()

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:orient')).be.eql('landscape')
          break
        }
        case 2: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('')

          const childEls = nodeListToArray(childEl.childNodes)

          should(childEls.length).be.eql(1)

          should(childEls[0].nodeName).be.eql('w:pPr')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:orient')).be.eql('landscape')
          should(findChildNode('w:type', sectionPrEl).getAttribute('w:val')).be.eql('continuous')
          break
        }
        case 3: {
          should(childEl.nodeName).be.eql('w:sectPr')

          should(findChildNode('w:pgSz', childEl).getAttribute('w:orient')).be.eql('landscape')
          should(findChildNode('w:type', childEl).getAttribute('w:val')).be.eql('continuous')
          break
        }
        default:
          throw new Error(`Unexpected child element "${childEl.nodeName}" at index ${index}`)
      }
    }
  })

  it('section break should still work with loop', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'section-break-with-loop.docx'))
          }
        }
      },
      data: {
        chapters: [
          { name: 'Chapter 1', description: 'lorem ipsum 1' },
          { name: 'Chapter 2', description: 'lorem ipsum 2' },
          { name: 'Chapter 3', description: 'lorem ipsum 3' },
          { name: 'Chapter 4', description: 'lorem ipsum 4' }
        ]
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const files = await decompress()(result.content)

    const doc = new DOMParser().parseFromString(
      files.find(f => f.path === 'word/document.xml').data.toString()
    )

    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    should(paragraphEls.length).be.eql(8)

    const sectionPrEls = nodeListToArray(doc.getElementsByTagName('w:sectPr'))

    should(sectionPrEls.length).be.eql(5)

    const bodyChildEls = nodeListToArray(doc.getElementsByTagName('w:body')[0].childNodes)

    should(bodyChildEls.length).be.eql(9)

    for (const [index, childEl] of bodyChildEls.entries()) {
      switch (index) {
        case 0: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Chapter 1')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 1: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('lorem ipsum 1')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 2: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Chapter 2')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 3: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('lorem ipsum 2')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 4: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Chapter 3')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 5: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('lorem ipsum 3')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 6: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('Chapter 4')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 7: {
          should(childEl.nodeName).be.eql('w:p')
          should(childEl.textContent).be.eql('lorem ipsum 4')

          const sectionPrEl = getSectionEl(childEl)

          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', sectionPrEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        case 8: {
          should(childEl.nodeName).be.eql('w:sectPr')

          should(findChildNode('w:pgSz', childEl).getAttribute('w:w')).be.eql('12240')
          should(findChildNode('w:pgSz', childEl).getAttribute('w:h')).be.eql('15840')
          break
        }
        default:
          throw new Error(`Unexpected child element "${childEl.nodeName}" at index ${index}`)
      }
    }
  })

  it('raw block in multiple paragraphs with multiple sections', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        helpers: 'function raw (options) { return options.fn() }',
        docx: {
          templateAsset: {
            content: fs.readFileSync(path.join(docxDirPath, 'raw-block-multiple-sections.docx'))
          }
        }
      },
      data: {
        name: 'John'
      }
    })

    fs.writeFileSync(outputPath, result.content)

    const [doc] = await getDocumentsFromDocxBuf(result.content, ['word/document.xml'])
    const paragraphEls = nodeListToArray(doc.getElementsByTagName('w:p'))

    // the content of the raw block is kept as it is (e-sign tags)
    paragraphEls[0].textContent.should.be.eql('Sign: {{s:signer1}}')
    paragraphEls[1].textContent.should.be.eql('Date: {{d:signer1}}')
    paragraphEls[2].textContent.should.be.eql('John')
    doc.getElementsByTagName('w:bookmarkStart')[0].getAttribute('w:name').should.be.eql('signature')

    // the internal helper calls (section marks, bookmarks validation) are not evaluated in the raw block,
    // they should not be in the output
    doc.documentElement.toString().should.not.containEql('docxSData')
  })
})

describe('docx with extensions.docx.previewInWordOnline === false', () => {
  let reporter

  beforeEach(() => {
    reporter = jsreport()
      .use(require('../')({ preview: { enabled: false } }))
      .use(require('@jsreport/jsreport-handlebars')())
      .use(require('@jsreport/jsreport-assets')())
    return reporter.init()
  })

  afterEach(() => reporter.close())

  it('preview request should not return html', async () => {
    const result = await reporter.render({
      template: {
        engine: 'handlebars',
        recipe: 'docx',
        docx: {
          templateAsset: {
            content: fs.readFileSync(
              path.join(docxDirPath, 'variable-replace.docx')
            )
          }
        }
      },
      data: {
        name: 'John'
      },
      options: {
        preview: true
      }
    })

    result.content.toString().should.not.containEql('iframe')
  })
})
