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

const fs = require('fs');
const {join} = require('path');
const {execSync} = require('child_process');

const {mkdir, readdir, readFile, writeFile, unlink} = fs.promises;

// @ts-ignore
const babel = require('@babel/core');

/**
 * @type {{
 *   presets: string[],
 *   sourceMap: boolean,
 *   plugins: any[],
 *   comments: boolean,
 *   filename: string
 * }}
 */
const BABEL_OPTS = {
    presets: ['@babel/preset-typescript'],
    sourceMap: true,
    plugins: [
        // https://babel.dev/docs/en/babel-plugin-transform-typescript
        ['@babel/plugin-transform-typescript', {strictMode: true}],
        // https://babel.dev/docs/en/babel-plugin-transform-runtime
        '@babel/plugin-transform-runtime'
    ],
    comments: false,
    filename: ''
};

/**
 * One of them will be added to the BABEL_OPTS.plugin array
 * @type {{systemjs:string, commonjs:[string,object], umd:string}}
 */
const BABEL_MODULE_TARGETS = {
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-commonjs.html
    commonjs: [
        '@babel/plugin-transform-modules-commonjs',
        {
            // We disallow default exports in ONE.core (eslint rule)
            noInterop: true
        }
    ],
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-systemjs.html
    systemjs: '@babel/plugin-transform-modules-systemjs',
    // See https://babeljs.io/docs/en/next/babel-plugin-transform-modules-umd.html
    umd: '@babel/plugin-transform-modules-umd'
};

/**
 * @param {string} plugin
 * @returns {void}
 */
function addBabelPlugin(plugin) {
    switch (plugin) {
        case 'es2015':
            break;

        case 'commonjs':
        case 'systemjs':
        case 'umd':
            BABEL_OPTS.plugins.push(BABEL_MODULE_TARGETS[plugin]);
            break;

        default:
            throw new Error(
                'Option -m detected but no valid module system string (see usage with -h)'
            );
    }
}

exports.addBabelPlugin = addBabelPlugin;

/**
 * babel.transform returns
 * `['metadata', 'options', 'ast', 'code', 'map', 'sourceType']`
 * The "map" is an object of type `SourceMap`.
 * @typedef {object} SourceMap
 * @property {number} version
 * @property {string[]} sources
 * @property {string[]} names
 * @property {string} mappings
 * @property {string[]} sourcesContent
 */

/**
 * @param {string} code
 * @param {object} options - See https://babeljs.io/docs/en/options
 * @returns {Promise<{code:string, map:SourceMap}>} Returns the transformed code string
 */
function transform(code, options) {
    return new Promise((resolve, reject) => {
        // See https://babeljs.io/docs/en/babel-core
        // result: {code, map, ast}
        babel.transform(code, options, (/** @type {Error|null}*/ err, /** @type {any}*/ result) => {
            if (err) {
                return reject(err);
            }

            return resolve({code: result.code, map: result.map});
        });
    });
}

/**
 * @param {string} targetDir - Where to write the transpiled file to
 * @param {string} srcDir - Directory relative to PROJECT_ROOT
 * @param {string} file - The filename without path
 * @param {('nodejs'|'browser'|undefined)} system - nodejs, browser
 * @param {string} moduleTarget - commonjs, es2015, systemjs, umd
 * @returns {Promise<void>}
 */
async function transformAndWriteJsFile(targetDir, srcDir, file, system, moduleTarget) {
    if (!file.endsWith('.ts')) {
        return;
    }

    const fileBaseName = file.replace(/\.ts$/, '');
    const code = await readFile(join(__dirname, '..', srcDir, file), 'utf8');

    if (!code) {
        return console.warn(`WARNING: empty file ${file}`);
    }

    await mkdir(targetDir, {recursive: true});

    const destination = join(targetDir, fileBaseName);

    if (file.endsWith('.d.ts')) {
        if (targetDir === 'test') {
            return;
        }

        console.log(`Copying file ${join(srcDir, file)} ⇒ ${destination}.ts`);
        await writeFile(destination + '.ts', code, {flag: 'w'});
    } else {
        BABEL_OPTS.filename = file;

        const fileExtension =
            targetDir !== 'test' && system === 'nodejs' && moduleTarget === 'es2015'
                ? '.mjs'
                : '.js';

        console.log(`Processing file ${join(srcDir, file)} ⇒ ${destination}${fileExtension}`);

        const transformedCode = await transform(code, BABEL_OPTS);

        transformedCode.code += `\n//# sourceMappingURL=${fileBaseName}.js.map`;
        await writeFile(destination + fileExtension, transformedCode.code, {flag: 'w'});

        transformedCode.map.sources[0] = `../${srcDir}/` + transformedCode.map.sources[0];
        await writeFile(destination + fileExtension + '.map', JSON.stringify(transformedCode.map), {
            flag: 'w'
        });
    }
}

exports.transformAndWriteJsFile = transformAndWriteJsFile;

/**
 * @param {string} srcDir
 * @param {string} targetDir
 * @param {('nodejs'|'browser'|undefined)} system - nodejs, browser, undefined: build for PUBLISH
 * @param {string} moduleTarget - One of commonjs, es2015, systemjs, umd
 * @returns {Promise<void>}
 */
async function processAllFiles(srcDir, targetDir, system, moduleTarget) {
    console.log(`=> Processing directory ${srcDir}...`);

    const files = await readdir(srcDir);

    for (const file of files) {
        const stats = fs.statSync(join(srcDir, file));

        if (stats.isDirectory()) {
            if (
                system === undefined ||
                file.includes('system-' + system) ||
                // Ignore src/system/ dummy-stubs folder
                !file.startsWith('system')
            ) {
                await processAllFiles(
                    join(srcDir, file),
                    join(targetDir, file),
                    system,
                    moduleTarget
                );
            }
        } else {
            await transformAndWriteJsFile(targetDir, srcDir, file, system, moduleTarget);
        }
    }
}

exports.processAllFiles = processAllFiles;

/**
 * @param {string} srcDir
 * @param {string} targetDir
 * @returns {Promise<void>}
 */
async function createDeclarationFiles(srcDir, targetDir) {
    // The incremental build files can lead to unpredictable build issues for the full-build
    // run, possibly because the target directory is deleted first.
    try {
        console.log(`=> Remove tsc build cache file tsconfig.${srcDir}.tsbuildinfo`);
        await unlink(`tsconfig.${srcDir}.tsbuildinfo`);
    } catch (/** @type any */ err) {
        if (err.code !== 'ENOENT') {
            throw err;
        }
    }

    try {
        console.log(`=> Calling tsc for ${srcDir} => ${targetDir} to create declaration files...`);
        execSync(`npx --no-install tsc -p ${srcDir}/tsconfig.json --outDir ${targetDir}`, {
            stdio: 'inherit'
        });
    } catch (/** @type any */ err) {
        console.error(
            '\ntsc failed with ' +
                err.message +
                '   ERRORS CAN BE IGNORED if the declaration files were creasted.\n'
        );
    }
}

exports.createDeclarationFiles = createDeclarationFiles;
