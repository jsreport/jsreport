const cjsState = require('./cjs-state.js')
const { state: esmState, cjsStateFromESM } = require('./esm-state.mjs')

module.exports = { cjsState, esmState, cjsStateFromESM }
