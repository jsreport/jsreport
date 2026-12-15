import createLintRunner from './createLintRunner'

const lint = createLintRunner()

/* eslint-disable-next-line no-undef */
self.addEventListener('message', (event) => {
  const { filename, code, version } = event.data

  if (!filename && !code) {
    return
  }

  const markers = lint(code, filename)

  /* eslint-disable-next-line no-undef */
  self.postMessage({
    markers,
    version
  })
})
