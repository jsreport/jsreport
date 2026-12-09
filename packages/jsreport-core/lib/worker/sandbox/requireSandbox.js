const Module = require('module')
const os = require('os')
const path = require('path')
const resolveFilename = require('./resolveFilename')
const isolatedRequire = require('./isolatedRequire')

const REQUIRE_RESOLVE_CACHE = new Map()
const ROOT_FOUND_MODULES = new Map()

module.exports = function createSandboxRequire (safeExecution, isolateModules, modulesCache, {
  rootDirectory,
  requirePaths,
  requireMap,
  allowedModules,
  compileScript,
  formatError,
  onRequireESM
}) {
  if (rootDirectory == null || !path.isAbsolute(rootDirectory)) {
    throw new Error(`rootDirectory must be an absolute path, path: ${rootDirectory}`)
  }

  const rootProxyPath = path.join(rootDirectory, '___sandbox___')

  let modulesMeta

  if (isolateModules) {
    const rootModule = new isolatedRequire.IsolatedModule(rootProxyPath, null)
    rootModule.filename = rootProxyPath
    rootModule.paths = Module._nodeModulePaths(rootProxyPath)
    rootModule.loaded = true

    modulesMeta = {
      rootModule,
      modulesCache,
      onRequireESM
    }
  }

  const requireFromRootDirectory = Module.createRequire(rootProxyPath)

  if (isolateModules) {
    const requireExtensions = Object.create(null)
    isolatedRequire.setDefaultRequireExtensions(requireExtensions, requireFromRootDirectory, compileScript, onRequireESM)
    modulesMeta.requireExtensions = requireExtensions
  }

  return function sandboxRequire (moduleId, { context, useMap = true, allowAllModules = false } = {}) {
    if (useMap && requireMap) {
      const mapResult = requireMap(moduleId, { context })

      if (mapResult != null) {
        return mapResult
      }
    }

    if (!safeExecution || allowAllModules || allowedModules === '*') {
      return doRequire(moduleId, requireFromRootDirectory, rootProxyPath, requirePaths, modulesMeta)
    }

    const m = allowedModules.find(mod => (mod.id || mod) === moduleId)

    if (m) {
      return doRequire(m.path || moduleId, requireFromRootDirectory, rootProxyPath, requirePaths, modulesMeta)
    }

    const error = new Error(
      `require of "${moduleId}" module has been blocked.`
    )

    if (formatError) {
      formatError(error, moduleId)
    }

    throw error
  }
}

function doRequire (moduleId, requireFromRootDirectory, rootProxyPath, _requirePaths, modulesMeta) {
  const isolateModules = modulesMeta != null
  const searchedPaths = []
  const requirePaths = _requirePaths || []
  const _require = isolateModules ? isolatedRequire : requireFromRootDirectory
  const extraRequireParams = []

  const resolveModule = (mId, ...args) => {
    let normalizedModuleId = mId

    if (normalizedModuleId === '..' || normalizedModuleId === '.') {
      // NOTE: we need to manually normalize because node has a bug
      // https://github.com/nodejs/node/issues/47000
      // when using require.resolve and using options.paths, it does not recognize for "..", "."
      // to be relative, just other cases work like "../", "..\\",
      // so when we detect this case we normalize it in order for node to resolve correctly
      normalizedModuleId = normalizedModuleId + path.sep
    }

    return requireFromRootDirectory.resolve(normalizedModuleId, ...args)
  }

  if (isolateModules) {
    extraRequireParams.push(modulesMeta, resolveModule)
  }

  // invalid ids go directly to the require, so it throws its own validation errors
  // (resolve does not validate the same, for example it treats "" as a module that does not exist)
  if (typeof moduleId !== 'string' || moduleId === '') {
    return executeRequire(_require, resolveModule, moduleId, ...extraRequireParams)
  }

  // the first candidate is the module id, then the module id joined with each require path
  for (let i = -1; i < requirePaths.length; i++) {
    const candidate = i === -1 ? moduleId : path.join(requirePaths[i], moduleId)

    // we check that the module can be found first and only then we execute it, this is needed
    // to distinguish a module that does not exist from a module that exists but fails to load
    // because something it requires does not exist (both errors have the MODULE_NOT_FOUND code)
    try {
      ensureModuleCanBeFound(resolveModule, rootProxyPath, candidate)
    } catch (e) {
      if (e.code === 'MODULE_NOT_FOUND') {
        if (!searchedPaths.includes(candidate)) {
          searchedPaths.push(candidate)
        }

        continue
      }

      throw createRequireError(candidate, e)
    }

    return executeRequire(_require, resolveModule, candidate, ...extraRequireParams)
  }

  const error = new Error(`Unable to find module ${moduleId}${os.EOL}The require calls:${os.EOL}${searchedPaths.map(p => `require('${p}')`).join(os.EOL)}${os.EOL}`)

  error.code = 'MODULE_NOT_FOUND'

  throw error
}

// throws the resolve error when the module can not be found.
// we use nested collections (instead of a single key that joins root and id) to avoid creating
// a new string per call, this is a hot path (for example lazy require inside helper called in a loop)
function ensureModuleCanBeFound (resolveModule, rootProxyPath, moduleId) {
  let foundModules = ROOT_FOUND_MODULES.get(rootProxyPath)

  if (foundModules === undefined) {
    foundModules = new Set()
    ROOT_FOUND_MODULES.set(rootProxyPath, foundModules)
  }

  if (foundModules.has(moduleId)) {
    return
  }

  resolveModule(moduleId)
  foundModules.add(moduleId)
}

function executeRequire (_require, resolveModule, moduleId, ...restOfParams) {
  const isolateModules = restOfParams.length > 0
  const shouldHandleModuleResolveFilenameOptimization = !isolateModules

  const originalModuleResolveFilename = Module._resolveFilename

  try {
    if (shouldHandleModuleResolveFilenameOptimization) {
      // when isolate modules is disabled we add an extra cache here to optimize require resolution,
      // basically we want to avoid the overhead that node require resolution
      // adds when trying to resolve the filename/path of a module, because even if the module
      // is cached in require.cache module filename/path resolution still happens and have a cost
      const customResolveFilename = (...args) => {
        const customResolveModule = (...resolveArgs) => {
          Module._resolveFilename = originalModuleResolveFilename
          try {
            return resolveModule(...resolveArgs)
          } finally {
            Module._resolveFilename = customResolveFilename
          }
        }

        return optimizedResolveFilename(customResolveModule, ...args)
      }

      Module._resolveFilename = customResolveFilename
    }

    const result = _require(moduleId, ...restOfParams)

    if (shouldHandleModuleResolveFilenameOptimization) {
      Module._resolveFilename = originalModuleResolveFilename
    }

    return result
  } catch (e) {
    if (shouldHandleModuleResolveFilenameOptimization) {
      Module._resolveFilename = originalModuleResolveFilename
    }

    throw createRequireError(moduleId, e)
  }
}

function createRequireError (moduleId, e) {
  const error = new Error(`Unable to require module ${moduleId}. ${e.message}${os.EOL}${e.stack}`)

  // propagate the original error code (like ERR_REQUIRE_ASYNC_MODULE or MODULE_NOT_FOUND
  // of a dependency) so it is visible in stack trace, or it is available for user code
  if (e.code != null) {
    error.code = e.code
  }

  return error
}

function optimizedResolveFilename (resolveModule, request, parent, isMain, options) {
  return resolveFilename(REQUIRE_RESOLVE_CACHE, resolveModule, request, { parentModulePath: parent?.path, options })
}
