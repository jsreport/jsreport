const os = require('os')
const createContainersManager = require('./containersManager')
const createServersChecker = require('./serversChecker')
const Allocate = require('./allocate')

module.exports = (reporter, {
  discriminatorPath,
  containerParallelRequestsLimit,
  pingServersInterval,
  pingHealthyInterval,
  container,
  subnet,
  network,
  reportTimeoutMargin,
  releaseTimeout,
  busyQueueWaitingTimeout,
  numberOfWorkers,
  customContainersPoolFactory
}, workerOptions, workerSystemOptions) => {
  reporter.options.ip = reporter.options.ip || getLocalIpV4Address()

  const serversChecker = createServersChecker(reporter, {
    ip: reporter.options.ip,
    stack: reporter.options.stack,
    pingInterval: pingServersInterval,
    healthyInterval: pingHealthyInterval
  })

  const containersManager = createContainersManager({
    hostIp: reporter.options.ip,
    network,
    subnet,
    numberOfWorkers,
    container,
    busyQueueWaitingTimeout,
    logger: reporter.logger,
    tempDirectory: reporter.options.tempDirectory,
    containerParallelRequestsLimit,
    customContainersPoolFactory,
    initData: {
      workerOptions,
      workerSystemOptions
    }
  })

  const allocate = Allocate({
    reporter,
    containersManager,
    ip: reporter.options.ip,
    stack: reporter.options.stack,
    serversChecker,
    discriminatorPath,
    reportTimeoutMargin,
    releaseTimeout
  })

  return {
    serversChecker,
    containersManager,
    allocate,
    convertUint8ArrayToBuffer: () => {},
    async init () {
      await serversChecker.startPingInterval()
      await serversChecker.startStatusInterval()
      await containersManager.start()
      reporter.logger.debug('docker manager initialized correctly')
    },
    async close () {
      try {
        reporter.logger.debug(`Unsetting tenants with in worker ${reporter.options.ip} ${reporter.options.stack}`)
        // other servers stop delegating requests to this server
        await reporter.documentStore.internalCollection('tenantWorkers').remove({
          ip: reporter.options.ip,
          stack: reporter.options.stack
        })
      } catch (e) {
        reporter.logger.error(`Error while trying to unset tenants with in worker: ${e.message}`)
      }

      try {
        serversChecker.stopPingInterval()
        serversChecker.stopStatusInterval()
        await containersManager.close()
      } catch (e) {
        reporter.logger.error(`Error while trying to remove containers: ${e.message}`)
      }
    },
    workerOptions,
    workerSystemOptions
  }
}

function getLocalIpV4Address () {
  const addresses = Object.values(os.networkInterfaces()).flatMap(addresses => addresses ?? [])

  const ip = addresses.find((address) => address.family === 'IPv4' && !address.internal)?.address

  if (ip == null) {
    throw new Error('Could not find and IP v4 address')
  }

  return ip
}
