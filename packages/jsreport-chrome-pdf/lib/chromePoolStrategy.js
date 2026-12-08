const conversion = require('./conversion')
const preparePageSource = require('./preparePageSource')
const { killBrowser } = require('./killBrowser')

const closingErrorMessage = 'Chrome pool is closing'

module.exports = ({ reporter, puppeteer, options }) => {
  const pool = []
  const tasksQueue = []
  const { numberOfWorkers } = options
  let closing = false
  const isClosing = () => closing

  if (numberOfWorkers < 1) {
    throw new Error('"numberOfWorkers" must be a number greater or equal than 1')
  }

  const execute = async ({ strategy, launchOptions, conversionOptions, req, imageExecution, allowLocalFilesAccess, onOutput, res }) => {
    let browserInfo
    let browserContext
    let releaseBrowser
    let crashError = false
    let timeoutError = false
    let protocolError = false

    const pageSource = await preparePageSource(reporter, imageExecution, allowLocalFilesAccess, conversionOptions, res)

    try {
      const result = await conversion({
        reporter,
        getBrowser: async () => {
          const allocation = await allocateBrowser(
            puppeteer,
            pool,
            tasksQueue,
            {
              numberOfWorkers,
              launchOptions,
              isClosing
            }
          )

          browserInfo = allocation.browserInfo
          releaseBrowser = allocation.releaseBrowser

          return browserInfo.instance
        },
        getPage: async (browser) => {
          browserContext = await browser.createBrowserContext()
          return browserContext.newPage()
        },
        pageSource,
        strategy,
        req,
        timeout: reporter.getReportTimeout(req),
        allowLocalFilesAccess,
        imageExecution,
        options: conversionOptions
      })

      const output = {
        type: result.type,
        content: result.content
      }

      if (onOutput) {
        await onOutput(output)
        delete output.content
      }

      return output
    } catch (err) {
      if (err.workerCrashed) {
        crashError = true
      } else if (err.workerTimeout) {
        timeoutError = true
      } else if (isProtocolError(err)) {
        // the browser can get into a state in which every protocol call fails
        // (for example "Page.printToPDF: Printing failed"), we don't want to keep such instance in the pool
        protocolError = true
        reporter.logger.warn(`Chrome protocol error, the browser instance will be replaced: ${err.message}`, req)
      }

      throw err
    } finally {
      if ((crashError || timeoutError || protocolError) && browserInfo) {
        recycleBrowser(puppeteer, browserInfo, launchOptions, { isClosing }).catch(() => {}).then(() => {
          tryFlushTasksQueue(puppeteer, pool, tasksQueue)
        })
      } else {
        try {
          if (browserContext) {
            await browserContext.close()
          }
        } catch (error) {
          releaseBrowser = null
          reporter.logger.warn(`Unable to close the Chrome browser context: ${error.message}`, req)
          await recycleBrowser(puppeteer, browserInfo, launchOptions, { isClosing }).catch(() => {})
        } finally {
          if (releaseBrowser) {
            releaseBrowser()
          }
          tryFlushTasksQueue(puppeteer, pool, tasksQueue)
        }
      }
    }
  }

  execute.kill = async () => {
    closing = true

    for (const task of tasksQueue.splice(0)) {
      task.reject(new Error(closingErrorMessage))
    }

    await Promise.all(pool.map(async (browserInfo) => {
      if (browserInfo.recycling) {
        await Promise.race([browserInfo.recycling, new Promise((resolve) => setTimeout(resolve, 4000).unref())])
      }

      if (!browserInfo.instance) {
        return
      }

      const instance = browserInfo.instance

      browserInfo.instance = null
      await killBrowser(instance)
    }))
  }

  return execute
}

function isProtocolError (err) {
  return err != null && (
    err.name === 'ProtocolError' ||
    err.name === 'TargetCloseError' ||
    err.name === 'ConnectionClosedError'
  )
}

async function createBrowser (puppeteer, browserInfo, launchOptions) {
  browserInfo.instance = await puppeteer.launch(launchOptions)

  browserInfo.instance.on('disconnected', () => {
    // clean references when the browser is no longer active (it has crashed or closed)
    browserInfo.instance = null
  })
}

async function allocateBrowser (puppeteer, pool, tasksQueue, options) {
  const { numberOfWorkers, launchOptions, isClosing } = options

  if (isClosing()) {
    throw new Error(closingErrorMessage)
  }

  let browserInfo

  if (pool.length < numberOfWorkers) {
    browserInfo = { instance: undefined, isBusy: true }
    pool.push(browserInfo)

    try {
      await createBrowser(puppeteer, browserInfo, launchOptions)
    } catch (e) {
      const index = pool.indexOf(browserInfo)

      if (index !== -1) {
        pool.splice(index, 1)
      }

      throw e
    }
  } else {
    // simple round robin balancer across browsers,
    // get the first available browser from the list
    const availableBrowserIndex = pool.findIndex((b) => b.isBusy === false)

    if (availableBrowserIndex !== -1) {
      browserInfo = pool.splice(availableBrowserIndex, 1)[0]
      browserInfo.isBusy = true
      // ..and then if browser found then make it the last item in the list
      // to continue the rotation
      pool.push(browserInfo)

      // we check that instance exists, in theory there will be always an instance,
      // however there is small chance that an error while recycling a chrome instance happens
      // and we end with .instance being null, in which case we need to create it here
      if (browserInfo.instance == null) {
        try {
          await createBrowser(puppeteer, browserInfo, launchOptions)
        } catch (e) {
          browserInfo.isBusy = false
          throw e
        }
      }
    } else {
      return new Promise((resolve, reject) => {
        tasksQueue.push({ resolve, reject, options })
      })
    }
  }

  return {
    browserInfo,
    releaseBrowser: () => {
      browserInfo.isBusy = false
    }
  }
}

async function recycleBrowser (puppeteer, browserInfo, launchOptions, { isClosing } = {}) {
  browserInfo.isBusy = true

  let resolveRecycling

  browserInfo.recycling = new Promise((resolve) => {
    resolveRecycling = resolve
  })

  try {
    if (browserInfo.instance) {
      const instance = browserInfo.instance
      browserInfo.instance = null
      await killBrowser(instance)
    }

    // clean the property before trying to get new instance, this let us
    // create the instance later if for some reason the instance can not be
    // created during recycling
    browserInfo.instance = null

    if (isClosing()) {
      return
    }

    await createBrowser(puppeteer, browserInfo, launchOptions)
  } finally {
    browserInfo.recycling = null

    if (resolveRecycling) {
      resolveRecycling()
    }

    browserInfo.isBusy = false
  }
}

function tryFlushTasksQueue (puppeteer, pool, tasksQueue) {
  if (tasksQueue.length === 0) {
    return
  }

  const task = tasksQueue.shift()

  allocateBrowser(puppeteer, pool, tasksQueue, task.options).then(task.resolve).catch(task.reject)
}
