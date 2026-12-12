// Preload for the capture CLI. Leave the shared gallery to the coordinator.
const fs = require('node:fs')
const { resolve } = require('node:path')
const gallery = resolve(__dirname, '..', 'index.html')
const write = fs.writeFileSync
fs.writeFileSync = function (file, ...args) {
  if (typeof file === 'string' && resolve(file) === gallery) return
  return write.call(this, file, ...args)
}
require('node:module').syncBuiltinESMExports()
