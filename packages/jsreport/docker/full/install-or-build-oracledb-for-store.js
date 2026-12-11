const fs = require('fs')
const { parseArgs } = require('util')
const spawnSync = require('child_process').spawnSync

const storePackageName = '@jsreport/jsreport-oracle-store'

const { values: argv } = parseArgs({
  options: {
    target: { type: 'string' },
    storeVersion: { type: 'string' },
    // the store is already part of the workspace (Dockerfile.local),
    // so we skip its npm install and read the oracledb version from its package.json
    localStore: { type: 'boolean', default: false }
  }
})

if (!argv.target) {
  throw new Error('target is required')
}

if (argv.localStore && argv.storeVersion) {
  throw new Error('storeVersion can not be used together with localStore')
}

if (!argv.localStore && !argv.storeVersion) {
  throw new Error('storeVersion is required when not using localStore')
}

let npmInstallWithError = false

const storeFullPackage = `${storePackageName}@${argv.storeVersion}`

if (!argv.localStore && process.env.NIGHTLY_BUILD == null) {
  const installArgs = ['npm', 'install', storeFullPackage, '--save', '--save-exact']

  console.log(`running ${installArgs.join(' ')}\n`)

  const { error: npmInstallError, stdout: npmInstallStdout, stderr: npmInstallStderr, status: npmInstallStatus } = spawnSync(installArgs[0], installArgs.slice(1), {
    stdio: 'pipe',
    shell: true
  })

  const installOutput = npmInstallStdout != null ? npmInstallStdout.toString().trim() : ''
  const installOutputErr = npmInstallStderr != null ? npmInstallStderr.toString().trim() : ''

  if (installOutput !== '') {
    console.log(installOutput)
  }

  if (installOutputErr !== '') {
    console.error(installOutputErr)
  }

  if (npmInstallError || npmInstallStatus !== 0) {
    npmInstallWithError = true

    if (npmInstallError) {
      console.error('install error:', npmInstallError)
    }

    console.error('\ninstall failed to run')
  } else {
    console.log(`\ninstall ${storeFullPackage} finished successfully`)
  }
}

let oracledbDepInstalled = fs.existsSync('/app/node_modules/oracledb')

if (!oracledbDepInstalled) {
  console.log('\noracledb not found after npm install..')
}

if (!oracledbDepInstalled || npmInstallWithError) {
  if (argv.target === 'linux/amd64') {
    // if there was error during the install for amd64 we just exit with the failing
    process.exit(1)
  } else {
    // for the arm64 we try to build the oracledb dep from source
    const oracledbVersion = argv.localStore ? getOracledbVersionFromLocalStore() : getOracledbVersionFromRegistry()

    console.log(`building oracledb@${oracledbVersion} from source\n`)

    const buildArgs = ['bash', 'build-oracledb-src.sh', oracledbVersion]

    const { error: buildError, status: buildStatus } = spawnSync(buildArgs[0], buildArgs.slice(1), {
      stdio: 'inherit',
      shell: true
    })

    if (buildError || buildStatus !== 0) {
      npmInstallWithError = true

      if (buildError) {
        throw buildError
      }

      process.exit(1)
    }

    oracledbDepInstalled = fs.existsSync('/app/node_modules/oracledb')

    if (!oracledbDepInstalled) {
      console.log('\noracledb not found after manual build..')
    } else {
      console.log('\noracledb manual build finished correctly..')
    }
  }
}

function getOracledbVersionFromLocalStore () {
  const storePackageJsonPath = require.resolve(`${storePackageName}/package.json`, { paths: [process.cwd()] })
  const storePackageJson = JSON.parse(fs.readFileSync(storePackageJsonPath, 'utf8'))
  const oracledbVersion = storePackageJson.dependencies?.oracledb ?? storePackageJson.optionalDependencies?.oracledb

  if (oracledbVersion == null) {
    throw new Error(`Can not find oracledb version in the local ${storePackageName} package at ${storePackageJsonPath}`)
  }

  return oracledbVersion
}

function getOracledbVersionFromRegistry () {
  let oracledbVersion = getOracledbVersionFrom(storeFullPackage, 'dependencies')

  if (oracledbVersion == null) {
    oracledbVersion = getOracledbVersionFrom(storeFullPackage, 'optionalDependencies')
  }

  if (oracledbVersion == null) {
    throw new Error(`Can not find oracledb version in the ${storeFullPackage} package`)
  }

  return oracledbVersion
}

function getOracledbVersionFrom (pkg, from) {
  const viewDepsArgs = ['npm', 'view', pkg, from, '--json']
  let version

  console.log(`\nrunning ${viewDepsArgs.join(' ')}\n`)

  const { error: viewDepsError, stdout: viewDepsStdout, stderr: viewDepsStderr, status: viewDepsStatus } = spawnSync(viewDepsArgs[0], viewDepsArgs.slice(1), {
    stdio: 'pipe',
    shell: true
  })

  const viewDepsOutput = viewDepsStdout != null ? viewDepsStdout.toString().trim() : ''
  const viewDepsOutputErr = viewDepsStderr != null ? viewDepsStderr.toString().trim() : ''

  if (viewDepsError || viewDepsStatus !== 0) {
    if (viewDepsOutput !== '') {
      console.log(viewDepsOutput)
    }

    if (viewDepsOutputErr !== '') {
      console.error(viewDepsOutputErr)
    }

    if (viewDepsError) {
      console.error(`view ${from} error:`, viewDepsError)
    }

    process.exit(1)
  }

  const dependencies = JSON.parse(viewDepsOutput)

  if (dependencies.oracledb != null) {
    version = dependencies.oracledb
  }

  return version
}
