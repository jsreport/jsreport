const Workers = require('../')
const path = require('path')
const should = require('should')

describe('advanced workers', () => {
  let workers

  afterEach(() => {
    if (workers) {
      return workers.close()
    }
  })

  it('simple init and return should work', async () => {
    workers = Workers({
      myInitData: 'foo'
    }, {
      workerModule: path.join(__dirname, 'workers', 'simple.js'),
      numberOfWorkers: 1
    })
    await workers.init()
    const { execute } = await workers.allocate()

    const result = await execute({
      someData: 'hello',
      myBuf: Buffer.from('abc')
    })
    workers.convertUint8ArrayToBuffer(result)

    result.actionData.someData.should.be.eql('hello')
    result.actionData.myBuf.toString().should.be.eql('abc')
    result.initData.myInitData.should.be.eql('foo')
  })

  it('multiple executions should keep the same worker state', async () => {
    workers = Workers({
      myInitData: 'foo'
    }, {
      workerModule: path.join(__dirname, 'workers', 'simple.js'),
      numberOfWorkers: 1
    })
    await workers.init()
    const worker1 = await workers.allocate()
    await worker1.execute({})
    await worker1.release()
    const worker2 = await workers.allocate()
    const result = await worker2.execute({})
    await worker2.release()
    result.workerState.counter.should.be.eql(2)
  })

  it('should be possible to execute action in main from worker', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'executeMain.js'),
      numberOfWorkers: 1
    })

    await workers.init()

    const worker = await workers.allocate()
    const result = await worker.execute({
      someData: 'hello'
    }, {
      executeMain: (data) => (data)
    })

    result.someData.should.be.eql('hello')
  })

  it('should throw error when user code in worker throws', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'error.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    try {
      const worker = await workers.allocate()
      await worker.execute({
        someData: 'hello'
      })
      throw new Error('should have failed')
    } catch (e) {
      e.someProp.should.be.eql('foo')
      e.message.should.containEql('my error')
      e.stack.should.containEql('error.js')
    }
  })

  it('should throw error when user code in timer in worker throws', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'errorInTimer.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    try {
      const worker = await workers.allocate()
      await worker.execute({
        someData: 'hello'
      })
      throw new Error('should have failed')
    } catch (e) {
      e.someProp.should.be.eql('foo')
      e.message.should.containEql('my error')
      e.stack.should.containEql('errorInTimer.js')
    }
  })

  it('should pass error from the main into executeMain', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'executeMain.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    try {
      const worker = await workers.allocate()
      await worker.execute({
        someData: 'hello'
      }, {
        executeMain: (data) => {
          const e = new Error('my error')
          e.someProp = 'foo'
          throw e
        }
      })
      throw new Error('should have failed')
    } catch (e) {
      e.someProp.should.be.eql('foo')
      e.message.should.containEql('my error')
    }
  })

  it('should wait until all callbacks are processed before it exits the worker', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'executeMainDontWait.js'),
      numberOfWorkers: 1
    })

    await workers.init()

    let wasResolved = false
    const worker = await workers.allocate()
    await worker.execute({}, {
      executeMain: () => {
        return new Promise((resolve) => {
          setTimeout(() => {
            wasResolved = true
            resolve()
          }, 100)
        })
      }
    })

    wasResolved.should.be.true()
  })

  it('should process parallel executeMain in correct order', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'parallelExecuteMain.js'),
      numberOfWorkers: 1
    })

    await workers.init()
    const worker = await workers.allocate()
    const res = await worker.execute({}, {
      executeMain: (d) => {
        return new Promise((resolve) => {
          setTimeout(() => resolve(d), Math.round(Math.random() * 10))
        })
      }
    })

    for (let i = 0; i < 10; i++) {
      res[i].should.be.eql(i)
    }
  })

  it('should throw on timeout', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'timeout.js'),
      numberOfWorkers: 1
    })

    await workers.init()
    const worker = await workers.allocate()
    try {
      await worker.execute({}, {
        timeout: 20
      }).should.be.rejectedWith(/Timeout/)
    } finally {
      await worker.release()
    }
  })

  it('should throw on timeout during allocate', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'timeout.js'),
      numberOfWorkers: 1
    })

    await workers.init()
    workers.allocate()
    await workers.allocate({}, { timeout: 10 }).should.be.rejectedWith(/Timeout/)
  })

  it('should be able to abort running request', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'timeout.js'),
      numberOfWorkers: 1
    })

    await workers.init()
    let worker = await workers.allocate()
    let executeError
    worker.execute({}).catch((e) => {
      executeError = e
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    await worker.release()

    worker = await workers.allocate()
    await worker.execute({
      endless: false
    })

    should(executeError).be.ok()
    executeError.message.should.containEql('aborted')
  })

  it('should tollerate second close', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'simple.js'),
      numberOfWorkers: 1
    })

    await workers.init()
    await workers.close()
    await workers.close()
  })

  it('should queue work', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'queue.js'),
      numberOfWorkers: 1
    })

    await workers.init()
    const promises = []
    for (let i = 0; i < 5; i++) {
      promises.push((async () => {
        const worker = await workers.allocate()
        await worker.execute({})
        return worker.release()
      })())
    }
    await Promise.all(promises)
  })

  it('should reboot after worker OOM', async () => {
    workers = Workers({
    }, {
      workerModule: path.join(__dirname, 'workers', 'memory.js'),
      numberOfWorkers: 1,
      resourceLimits: {
        maxOldGenerationSizeMb: 10
      }
    })

    await workers.init()
    let worker = await workers.allocate()

    await worker.execute({
      OOM: true
    }).should.be.rejected()
    await worker.release()

    worker = await workers.allocate()
    await worker.execute({
      OOM: false
    })
    await worker.release()
  })

  it('should return decorated error when worker unexpectedly exits', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'unexpectedExit.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    try {
      const worker = await workers.allocate()
      await worker.execute({})
      throw new Error('should have failed')
    } catch (e) {
      e.message.should.containEql('Worker unexpectedly exited')
    }
  })

  it('should handle case when worker errors after the response has been sent', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'errorInAsync.js'),
      numberOfWorkers: 1
    })
    await workers.init()
    const worker = await workers.allocate()
    await worker.execute({})

    // if the worker wouldn't be handling this case, there would be a ERR_MOCHA_MULTIPLE_DONE error so we just wait if it happens or not
    await new Promise((resolve) => setTimeout(() => resolve(), 100))
  })

  it('should replace worker that crashed after the response has been sent', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'crashAfterResponse.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    const worker = await workers.allocate()
    await worker.execute({ crashAfterResponse: true })
    await worker.release()

    // let the worker crash while it is idle in the pool
    await new Promise((resolve) => setTimeout(resolve, 200))

    const worker2 = await workers.allocate({}, { timeout: 2000 })
    const result = await worker2.execute({}, { timeout: 2000 })
    await worker2.release()

    result.should.be.eql('ok')
  })

  it('should fail fast when executing on worker that crashed while allocated', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'crashAfterResponse.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    const worker = await workers.allocate()
    await worker.execute({ crashAfterResponse: true })

    // let the worker crash while it is still allocated
    await new Promise((resolve) => setTimeout(resolve, 200))

    await worker.execute({}, { timeout: 2000 }).should.be.rejectedWith(/Worker unexpectedly exited/)
    await worker.release()

    const worker2 = await workers.allocate({}, { timeout: 2000 })
    const result = await worker2.execute({}, { timeout: 2000 })
    await worker2.release()

    result.should.be.eql('ok')
  })

  it('should replace worker that crashed while allocated and was released without another execution', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'crashAfterResponse.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    const worker = await workers.allocate()
    await worker.execute({ crashAfterResponse: true })

    // let the worker crash while it is still allocated
    await new Promise((resolve) => setTimeout(resolve, 200))

    await worker.release()

    const worker2 = await workers.allocate({}, { timeout: 2000 })
    const result = await worker2.execute({}, { timeout: 2000 })
    await worker2.release()

    result.should.be.eql('ok')
  })

  it('should retry when starting the replacement of a crashed worker fails', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'crashAfterResponse.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    const worker = await workers.allocate()

    try {
      process.env.ADVANCED_WORKERS_TEST_FAIL_INIT = 'true'
      await worker.execute({ crashAfterResponse: true })
      await worker.release()

      // let the worker crash and its replacement fail to init
      await new Promise((resolve) => setTimeout(resolve, 200))
    } finally {
      delete process.env.ADVANCED_WORKERS_TEST_FAIL_INIT
    }

    const worker2 = await workers.allocate({}, { timeout: 5000 })
    const result = await worker2.execute({}, { timeout: 2000 })
    await worker2.release()

    result.should.be.eql('ok')
  })

  it('should wait longer after each failed start of the replacement of a crashed worker', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'crashAfterResponse.js'),
      numberOfWorkers: 1
    })
    await workers.init()

    const worker = await workers.allocate()
    const originalConsoleError = console.error
    const retryMessages = []

    console.error = (msg) => {
      retryMessages.push(msg)
    }

    try {
      process.env.ADVANCED_WORKERS_TEST_FAIL_INIT = 'true'
      await worker.execute({ crashAfterResponse: true })
      await worker.release()

      // the first start and the first retry fail
      while (retryMessages.length < 2) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }

      delete process.env.ADVANCED_WORKERS_TEST_FAIL_INIT

      const worker2 = await workers.allocate({}, { timeout: 5000 })
      const result = await worker2.execute({}, { timeout: 2000 })
      await worker2.release()

      result.should.be.eql('ok')
    } finally {
      console.error = originalConsoleError
      delete process.env.ADVANCED_WORKERS_TEST_FAIL_INIT
    }

    retryMessages.length.should.be.eql(2)
    retryMessages[0].should.containEql('trying again in 1000ms')
    retryMessages[1].should.containEql('trying again in 2000ms')
  })

  it('release when execution in main thread', async () => {
    workers = Workers({ }, {
      workerModule: path.join(__dirname, 'workers', 'executeMain.js'),
      numberOfWorkers: 1
    })

    await workers.init()

    const worker = await workers.allocate()
    return worker.execute({
      someData: 'hello'
    }, {
      executeMain: async (data) => {
        worker.release()
      }
    }).should.be.rejectedWith(/aborted/)
  })
})
