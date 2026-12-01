const REPLACE_RETRY_DELAY = 1000
const REPLACE_RETRY_MAX_DELAY = 60000

module.exports = ({
  createWorker,
  numberOfWorkers
}) => {
  return {
    init () {
      this.workers = []
      this.tasksQueue = []

      const workersCreateFn = []

      for (let i = 0; i < numberOfWorkers; i++) {
        workersCreateFn.push(async () => {
          const worker = this._createWorker(i)
          await worker.init()
          this.workers.push(worker)
        })
      }
      return Promise.all(workersCreateFn.map(fn => fn()))
    },

    async close () {
      this.closed = true

      for (const w of this.workers) {
        await w.close()
      }
    },

    async allocate (data, opts) {
      const notBusyWorkers = this.workers.filter(w => w.isBusy !== true)

      const worker = notBusyWorkers.sort((a, b) => {
        if (a.lastUsed == null) {
          return -1
        }
        if (b.lastUsed == null) {
          return 1
        }
        return a.lastUsed <= b.lastUsed ? -1 : 1
      })[0]

      if (worker) {
        worker.isBusy = true
        worker.lastUsed = new Date()
        return {
          release: async () => {
            if (worker.needRestart || worker.running || worker.exited) {
              await this._replaceWorker(worker)
            } else {
              worker.isBusy = false
              this._flushTasksQueue()
            }
          },

          execute: async (userData, options = {}) => {
            try {
              worker.running = true
              return await worker.execute(userData, options)
            } catch (e) {
              if (e.code === 'WORKER_TIMEOUT' && options.timeoutErrorMessage) {
                e.message = options.timeoutErrorMessage
              }

              if (e.code === 'WORKER_TIMEOUT' || e.code === 'WORKER_CRASHED') {
                worker.needRestart = true
              }
              throw e
            } finally {
              worker.running = false
            }
          }
        }
      }

      let timeoutId

      return new Promise((resolve, reject) => {
        const task = { resolve, reject }
        this.tasksQueue.push(task)
        if (opts && opts.timeout) {
          timeoutId = setTimeout(() => {
            const taskIndex = this.tasksQueue.indexOf(task)
            if (taskIndex !== -1) {
              this.tasksQueue.splice(taskIndex, 1)
              task.reject(new Error('Timeout when waiting for worker'))
            }
          }, opts.timeout).unref()
        }
      }).finally(() => {
        if (timeoutId != null) {
          clearTimeout(timeoutId)
        }
      })
    },

    _createWorker (id) {
      const worker = createWorker(id)
      worker.id = id

      worker.onUnexpectedExit(() => {
        if (this.closed || worker.isBusy || !this.workers.includes(worker)) {
          // a busy worker belongs to a request, let the execute fail right away
          // and let its release handle replacing it
          return
        }

        // the thread died while idle in the pool, replace it before anyone gets it
        worker.isBusy = true
        this._replaceWorker(worker)
      })

      return worker
    },

    async _replaceWorker (oldWorker, attempt = 0) {
      if (this.closed) {
        return
      }

      let newWorker

      try {
        newWorker = this._createWorker(oldWorker.id)
        newWorker.isBusy = true
        this.workers = this.workers.map(w => w === oldWorker ? newWorker : w)
        oldWorker.close()
        await newWorker.init()
      } catch (e) {
        if (this.closed) {
          return
        }

        // wait longer after each failure, but never give up because that would lose the slot
        const delay = Math.min(REPLACE_RETRY_DELAY * 2 ** attempt, REPLACE_RETRY_MAX_DELAY)

        console.error(`Failed to start a new worker, trying again in ${delay}ms.`, e)

        setTimeout(() => this._replaceWorker(newWorker || oldWorker, attempt + 1), delay).unref()
        return
      }

      newWorker.isBusy = false
      this._flushTasksQueue()
    },

    _flushTasksQueue () {
      if (this.tasksQueue.length === 0) {
        return
      }

      const task = this.tasksQueue.shift()
      this.allocate().then(task.resolve).catch(task.reject)
    }
  }
}
