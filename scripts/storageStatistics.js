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
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Find hashes of unfinished Plans
 *
 * ## Usage:
 *
 * ```
 *   node ./lib/tools/storageStatistics.js PATH_TO_STORAGE
 * ```
 *
 * or just
 *
 * ```
 *   ./lib/tools/storageStatistics.js PATH_TO_STORAGE
 * ```
 * @file
 */

const {initInstance} = require('../lib/instance');
const {storageObjectsOverview} = require('../lib/storage-statistics');

const directory = process.argv[2];

if (!directory) {
    console.log(
        '\nUsage: ./scripts/storageStatistics.js [path]\n' +
            '\nExample: ./scripts/storageStatistics.js /C/ONE/\n'
    );
    process.exit(0);
}

/**
 * @returns {Promise<void>}
 */
async function run() {
    await initInstance({
        email: 'foo@bar.com',
        secret: '',
        name: 'Dontcare',
        directory
    });

    const result = await storageObjectsOverview();

    const unfinished = result.unfinishedPlans;

    let output = `
Total nr. of files: ${result.nrFiles}

Nr. of objects by type:

${Object.keys(result.typeCounts)
    .sort()
    .map(type => '  ' + type + ': ' + result.typeCounts[type])
    .join('\n')}

Nr. of unfinished Plans: ${unfinished.length}
`;

    if (unfinished.length > 0) {
        output += '\nHashes of unfinished Plan objects:\n' + JSON.stringify(unfinished, null, 4);
    }

    console.log(output);
}

run().catch(console.error);
