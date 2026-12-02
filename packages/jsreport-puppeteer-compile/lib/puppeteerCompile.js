const puppeteer = require('puppeteer')
const path = require('path')
const fs = require('fs')
const { compress, decompress } = require('./utils')

module.exports = async function (reporter, definition) {
  if (reporter.compilation) {
    const chromeExecutablePath = await puppeteer.executablePath()
    const chromePath = path.dirname(chromeExecutablePath)
    let chromeExecutableName = path.basename(chromeExecutablePath)

    if (fs.existsSync(path.join(chromePath, 'interactive_ui_tests.exe'))) {
      fs.unlinkSync(path.join(chromePath, 'interactive_ui_tests.exe'))
    }

    const pathToChromeArchive = path.join(reporter.options.tempDirectory, 'chrome.tar.gz')

    let chromeDirectory

    if (process.platform === 'darwin') {
      chromeDirectory = path.join(path.dirname(chromeExecutablePath), '../../../')
      // points to <Chrome app name>.app/Contents/MacOS/<Chrome exe name>
      chromeExecutableName = path.relative(chromeDirectory, chromeExecutablePath)
    } else {
      chromeDirectory = path.dirname(chromeExecutablePath)
    }

    await compress(chromeDirectory, pathToChromeArchive)

    reporter.compilation.value('chromeExeName', chromeExecutableName)
    reporter.compilation.resourceInTemp('chrome.tar.gz', pathToChromeArchive)
  }

  if (reporter.execution) {
    const archivePath = reporter.execution.resourceTempPath('chrome.tar.gz')

    reporter.options.chrome = reporter.options.chrome || {}
    reporter.options.chrome.launchOptions = reporter.options.chrome.launchOptions || {}

    const chromeExeName = reporter.execution.value('chromeExeName')

    // we let the user to customize the path to exe
    if (reporter.options.chrome.launchOptions.executablePath != null) {
      return
    }
    reporter.options.chrome.launchOptions.executablePath = path.join(
      path.dirname(archivePath),
      'chrome',
      chromeExeName
    )

    if (fs.existsSync(reporter.options.chrome.launchOptions.executablePath)) {
      reporter.logger.debug('skip decompressing chrome in temp because it already exists')
      return
    }

    reporter.initializeListeners.add('chrome exe', async () => {
      reporter.logger.debug('chrome decompress started')
      await decompress(archivePath, reporter.options.chrome.launchOptions.executablePath)
      reporter.logger.debug('chrome decompress finished')
    })
  }
}
