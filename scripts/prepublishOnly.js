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
 * @file Helper module with functions used by more than one script
 */

const fs = require('fs');
const {join} = require('path');
const {execSync} = require('child_process');

const {rm} = fs.promises;

const {addBabelPlugin, createDeclarationFiles, processAllFiles} = require('./_build-common');

const MODULE_SYSTEM = 'commonjs';

/**
 * @returns {Promise<void>}
 */
async function run() {
    console.log('\n========== Begin building one.core for PUBLISHING ==========');

    addBabelPlugin(MODULE_SYSTEM);

    await rm('lib', {recursive: true, force: true});
    await processAllFiles('src', 'lib', undefined, MODULE_SYSTEM);
    await createDeclarationFiles('src', 'lib');

    await processAllFiles('test', 'test', undefined, MODULE_SYSTEM);
    await createDeclarationFiles('test', 'test');

    await rm(join('lib', 'system'), {recursive: true, force: true});

    console.log('=> Generating doc/API/ using "jsdoc3"...');
    await rm(join('doc', 'API'), {recursive: true, force: true});
    execSync('jsdoc --verbose -a undefined -a public -c jsdoc.json', {stdio: 'inherit'});

    console.log('========== Done building one.core for PUBLISHING ==========\n');
}

process.chdir(join(__dirname, '..'));

run().catch(err => {
    console.log(err.message);
    process.exit(1);
});
