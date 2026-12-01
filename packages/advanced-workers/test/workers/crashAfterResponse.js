module.exports = () => {
  return {
    init: () => {
      // worker threads get a copy of process.env when they are created,
      // so tests can make only the workers started later fail
      if (process.env.ADVANCED_WORKERS_TEST_FAIL_INIT === 'true') {
        throw new Error('init failed')
      }
    },

    execute: (data) => {
      if (data.crashAfterResponse) {
        // the error is thrown after the response was sent, outside of any execution
        setTimeout(() => {
          throw new Error('crash after response')
        }, 0)
      }

      return 'ok'
    }
  }
}
