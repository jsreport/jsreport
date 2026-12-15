import should from 'should'
import createLintRunner from '../../../../src/components/Editor/workers/createLintRunner'

// these tests check only code in -> monaco markers out, they should not use the eslint api,
// so they keep working (and prove nothing changed) when eslint is upgraded
describe('editor lint runner', () => {
  let lint

  before(() => {
    lint = createLintRunner()
  })

  it('should give no markers for valid code with modern syntax', () => {
    const code = [
      "const _ = require('lodash')",
      'async function f (a) {',
      "  const r = await fetch(a?.url ?? 'x')",
      '  return { ...r, list: [...a.list] }',
      '}',
      'const t = await f()',
      'module.exports = { f, t }'
    ].join('\n')

    should(lint(code, 'helpers.js')).be.eql([])
  })

  it('should give no markers for empty code', () => {
    should(lint('', 'helpers.js')).be.eql([])
  })

  it('should give marker for syntax error', () => {
    const code = [
      'function f () {',
      '  const x = ',
      '}'
    ].join('\n')

    const markers = lint(code, 'helpers.js')

    should(markers).have.length(1)
    should(markers[0].message).startWith('Parsing error')

    should(markers[0]).match({
      severity: 8,
      startLineNumber: 3,
      startColumn: 1,
      source: 'eslint'
    })
  })

  it('should give marker for restricted global', () => {
    const code = [
      'function f () {',
      '  return location.href',
      '}'
    ].join('\n')

    should(lint(code, 'helpers.js')).be.eql([{
      severity: 8,
      startLineNumber: 2,
      startColumn: 10,
      endLineNumber: 2,
      endColumn: 11,
      message: "Unexpected use of 'location'. (no-restricted-globals)",
      source: 'eslint'
    }])
  })

  it('should give marker for rule from recommended set', () => {
    const code = [
      'const o = {',
      '  a: 1,',
      '  a: 2',
      '}'
    ].join('\n')

    should(lint(code, 'helpers.js')).be.eql([{
      severity: 8,
      startLineNumber: 3,
      startColumn: 3,
      endLineNumber: 3,
      endColumn: 4,
      message: "Duplicate key 'a'. (no-dupe-keys)",
      source: 'eslint'
    }])
  })

  it('should ignore jsreport asset calls and keep marker positions', () => {
    // without the preprocess step the {#asset} calls would be a parsing error
    const code = [
      '{#asset helpers.js @encoding=string}',
      'function f () {',
      '  {#asset x.js} debugger',
      '}'
    ].join('\n')

    should(lint(code, 'helpers.js')).be.eql([{
      severity: 8,
      startLineNumber: 3,
      startColumn: 17,
      endLineNumber: 3,
      endColumn: 18,
      message: "Unexpected 'debugger' statement. (no-debugger)",
      source: 'eslint'
    }])
  })
})
