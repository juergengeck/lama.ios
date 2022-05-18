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
 * @file Build project files for nodejs, React-Native or for browsers, and strip type annotations.
 */

const {execSync} = require('child_process');
const fs = require('fs');
const {join} = require('path');

const {rename, rm, stat} = fs.promises;

const {findHighestPkgJsonRefinioPlatform} = require('./_detect-platform.js');

/**
 * This function handles source installations from the Github repository.
 * @returns {Promise<void>}
 */
async function prepareSourceRepo() {
    // TRICKY/HACK: "npm install" of a Guthub repo URL first installs the repo into a temporary
    // directory and runs the installation script(s) there. Then it copies everything in
    // package.json "files" section over into node_modules and runs the installation scripts
    // *again*.
    // When installing from the Guthub repo - this function - we want to run the build script
    // only during that first phase inside the temporary directory.

    try {
        await stat('lib');
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }

        // 1st phase: lib/ Folder does not exist
        console.log('=> Calling build.js');
        execSync('node build.js', {stdio: 'inherit'});
    }

    // No error: stat() worked, the lib/ directory exists, so the 1st phase and the build have
    // already been done and we are in the 2nd phase where there is nothing to do.
}

/**
 * This function handles "binary" installations from the package. The package only has the files
 * listed in the "files" section of package.json
 * @returns {Promise<void>}
 */
async function preparePublishedPkg() {
    console.log('should not happen');
    /*console.log('========== Setup one.core ==========');

    const system = (await findHighestPkgJsonRefinioPlatform()) || 'nodejs';

    console.log(`Platform: "${system}"`);

    try {
        await stat(join('lib', 'system'));
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }

        console.log(`=> Moving lib/system-${system} => lib/system`);

        await rename(join('lib', `system-${system}`), join('lib', 'system'));

        console.log('=> Remove remaining lib/system-$PLATFORM folders PERMANENTLY');

        for (const p of ['nodejs', 'browser']) {
            await rm(join('lib', `system-${p}`), {recursive: true, force: true});
        }
    }

    console.log(`========== Done setting up one.core for platform "${system}" ==========`);*/
}

/**
 * Two options: package.json pointed to
 * - the GitHub source repository and this is a clone of the full repo
 * - the published package, which does not incldue source and development files
 * @returns {Promise<void>}
 */
async function run() {
    let st;

    try {
        st = await stat('src');
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }
    }

    if (st !== undefined && st.isDirectory()) {
        await prepareSourceRepo();
    } else {
        await preparePublishedPkg();
    }
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
