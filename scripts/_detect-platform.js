/*
  eslint-disable
  global-require,
  no-await-in-loop,
  no-console,
  require-jsdoc,
  no-sync,
  jsdoc/valid-types,
  @typescript-eslint/explicit-function-return-type,
  @typescript-eslint/no-use-before-define,
  @typescript-eslint/no-var-requires,
  @typescript-eslint/no-unsafe-call
 */

/**
 * @file Helper module with functions used by more than one script
 */

const fs = require('fs');
const {join} = require('path');

/**
 * @param {unknown} thing
 * @returns {thing is Record<string, any>}
 */
function isObject(thing) {
    return typeof thing === 'object' && thing !== null;
}

/**
 * @private
 * @param {string} dir
 * @returns {Promise<Record<string, any>|void>}
 */
async function readPkgJsonRefinio(dir) {
    try {
        const pJson = await fs.promises.readFile(join(dir, 'package.json'), 'utf8');
        const pkgJson = JSON.parse(pJson);
        return isObject(pkgJson) && isObject(pkgJson.refinio) ? pkgJson.refinio : undefined;
    } catch (_err) {
        // It is not a task of this build script to check for errors in package.json, and not
        // finding the file is not an error to begin with.
    }
}

/**
 * Iterare directories starting with the project directory and then upwards all the was to "/".
 * Check for a `package.json` file. Check for `refinio.platform` (string property). Remember the
 * last find. Stop iterating at the top and return the last find or undefined.
 * @returns {Promise<'nodejs'|'browser'|undefined>}
 */
async function findHighestPkgJsonRefinioPlatform() {
    /** @type {('nodejs' | 'browser' | undefined)} */
    let system;
    let dir = __dirname;
    let prevDir = '';

    while (dir !== prevDir) {
        const refinio = await readPkgJsonRefinio(dir);

        if (isObject(refinio)) {
            if (refinio.platform === 'nodejs' || refinio.platform === 'browser') {
                system = refinio.platform;
                console.log(
                    `Found refinio.platform "${refinio.platform}" in ${join(dir, 'package.json')}`
                );
            } else {
                console.error(
                    `Invalid refinio.platform "${refinio.platform}" in ${join(dir, 'package.json')}`
                );
            }
        }

        prevDir = dir;
        dir = join(dir, '..');
    }

    return system;
}

exports.findHighestPkgJsonRefinioPlatform = findHighestPkgJsonRefinioPlatform;
