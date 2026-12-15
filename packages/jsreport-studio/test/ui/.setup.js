const path = require('path')
const fs = require('fs')
const Module = require('module')
const jsreportStudioDev = require('@jsreport/studio-dev')
const createBabelOptions = jsreportStudioDev.babelOptions

const babelOptions = Object.assign(createBabelOptions({ withReact: true, withTransformRuntime: true }), {
  // we don't want to take config from babelrc files
  babelrc: false,
  // the eslint bundles are already built, no need to transpile them
  ignore: [/node_modules/, /static[\\/]dist[\\/]/]
})

require('@babel/register')(babelOptions);

// same aliases as in webpack/prod.config.js and webpack/dev.config.js,
// the bundles are built by "npm run build-eslint-browser" and "npm run build-babel-eslint-browser"
const bundleAliases = {
  'eslint-browser': path.join(__dirname, '../../static/dist/eslint-browser.js'),
  'babel-eslint-browser': path.join(__dirname, '../../static/dist/babel-eslint-browser.js')
}

const originalResolveFilename = Module._resolveFilename

Module._resolveFilename = function (request, ...args) {
  if (Object.prototype.hasOwnProperty.call(bundleAliases, request)) {
    const bundlePath = bundleAliases[request]

    if (!fs.existsSync(bundlePath)) {
      throw new Error(`"${request}" bundle not found at ${bundlePath}, run "npm run build-${request}" first`)
    }

    return bundlePath
  }

  return originalResolveFilename.call(this, request, ...args)
}

var JSDOM = require('jsdom').JSDOM;

var exposedProperties = ['window', 'navigator', 'document'];

var dom = new JSDOM('', {
  url: "http://localhost",
  pretendToBeVisual: true
}).window;

global.document = dom.document
global.window = document.defaultView
global.__DEVELOPMENT__ = false

Object.keys(document.defaultView).forEach((property) => {
  if (typeof global[property] === 'undefined') {
    exposedProperties.push(property);
    global[property] = document.defaultView[property];
  }
});

global.navigator = {
  userAgent: 'node.js'
};

//documentRef = document;
