#!/usr/bin/env node

'use strict';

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
 * @file Pre-install script
 */

const fs = require('fs');
const {join} = require('path');

const {readFile, writeFile, stat} = fs.promises;

/**
 * Two options: package.json pointed to
 * - the GitHub source repository and this is a clone of the full repo
 * - the published package, which does not incldue source and development files
 * @returns {Promise<void>}
 */
async function run() {
    try {
        await stat('src');
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }

        // ENOENT - No such file: This is a package installation. Do nothing.
        return;
    }

    // Installing from the Github repo. Here we try to find out if it is the first phase, the
    // installation into a temporary npm directory, or the second phase, when the files have
    // been copied from the temporary directory into node_modules.
    try {
        await stat('lib');
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }

        // ENOENT - No such directory: 1st phase: lib/ Folder does not exist yet
        // First phase: Installation into the temporsary npm directory.
        /*
        console.log('=> Github repo installation: Removing "files" section from package.json');

        // Remove "files" section from package.json because if present npm will copy over into
        // node_modules only those files and directories listed in the section. If asbent,
        // everything will be used.
        const packageJson = JSON.parse(await readFile('./package.json', 'utf8'));
        delete packageJson.files;
        await writeFile('./package.json', JSON.stringify(packageJson, null, 4) + '\n');*/
    }

    // Second phase run of the installation scripts: lib/ exists, it has been copied over from
    // the temproary installation directory.
    // Do nothing.
}

// process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
