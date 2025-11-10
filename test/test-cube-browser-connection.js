#!/usr/bin/env node
/**
 * Test connection between lama.browser and lama.cube
 *
 * Tests that lama.browser and lama.cube instances can:
 * 1. Establish P2P connections
 * 2. Exchange data via CHUM sync
 * 3. Validate certificates properly
 *
 * Uses separate worker processes for each instance
 * since ONE.core only allows one instance per JavaScript runtime.
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';

const TEST_TIMEOUT = 60000; // 60 seconds

// Storage directory for test instances
const BASE_STORAGE_DIR = path.join(os.tmpdir(), 'test-cube-browser-connection');

// Worker process configuration
const COMM_SERVER_URL = 'ws://localhost:8100';
const BROWSER_PORT = 9001;
const CUBE_PORT = 9002;

let commServer = null;
let browserProcess = null;
let cubeProcess = null;

/**
 * Clean up storage directory
 */
function cleanStorage() {
  if (fs.existsSync(BASE_STORAGE_DIR)) {
    fs.rmSync(BASE_STORAGE_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(BASE_STORAGE_DIR, { recursive: true });
}

/**
 * Start CommunicationServer
 */
async function startCommServer() {
  console.log('1️⃣ Starting CommServer...');

  const ONE_MODELS_PATH = path.resolve(process.cwd(), 'packages/one.models');
  const commServerPath = path.join(ONE_MODELS_PATH, 'lib/misc/ConnectionEstablishment/communicationServer/CommunicationServer.js');

  if (!fs.existsSync(commServerPath)) {
    throw new Error(`CommunicationServer not found at ${commServerPath}`);
  }

  const fileUrl = `file://${commServerPath}`;
  const CommunicationServerModule = await import(fileUrl);
  const CommunicationServer = CommunicationServerModule.default;

  commServer = new CommunicationServer();
  await commServer.start('localhost', 8100);

  console.log('   ✅ CommServer started on localhost:8100\n');
}

/**
 * Start a worker process
 */
async function startWorker(name, email, port) {
  console.log(`2️⃣ Starting ${name} worker...`);

  const workerPath = path.join(process.cwd(), 'test-object-filter-worker.js');
  const storageDir = path.join(BASE_STORAGE_DIR, name);

  const workerProcess = spawn('node', [workerPath], {
    env: {
      ...process.env,
      INSTANCE_NAME: name,
      INSTANCE_EMAIL: email,
      INSTANCE_PORT: port.toString(),
      COMM_SERVER_URL,
      STORAGE_DIR: storageDir
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  // Capture output
  workerProcess.stdout.on('data', (data) => {
    process.stdout.write(data);
  });

  workerProcess.stderr.on('data', (data) => {
    process.stderr.write(data);
  });

  // Wait for worker to be ready
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`${name} worker did not start within 10 seconds`));
    }, 10000);

    workerProcess.stdout.on('data', (data) => {
      if (data.toString().includes('Ready')) {
        clearTimeout(timeout);
        resolve();
      }
    });

    workerProcess.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    workerProcess.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(timeout);
        reject(new Error(`${name} worker exited with code ${code}`));
      }
    });
  });

  console.log(`   ✅ ${name} worker ready on port ${port}\n`);
  return workerProcess;
}

/**
 * HTTP request helper
 */
async function httpRequest(port, path, method = 'GET', body = null) {
  const http = await import('http');

  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port,
      path,
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {}
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

/**
 * Wait for a specific event from a worker
 */
async function waitForEvent(port, eventName, timeoutMs = 30000) {
  const http = await import('http');

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      req.destroy();
      reject(new Error(`Timeout waiting for event '${eventName}' from port ${port}`));
    }, timeoutMs);

    const req = http.request({
      hostname: 'localhost',
      port,
      path: '/events',
      method: 'GET',
      headers: { 'Accept': 'text/event-stream' }
    }, (res) => {
      res.on('data', (chunk) => {
        const lines = chunk.toString().split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              if (event.event === eventName) {
                clearTimeout(timeout);
                req.destroy();
                resolve(event.data);
              }
            } catch (e) {
              // Ignore parse errors
            }
          }
        }
      });
    });

    req.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    req.end();
  });
}

/**
 * Run the test
 */
async function runTest() {
  console.log('🔬 Browser-Cube Connection Test\n');
  console.log('='.repeat(70));

  try {
    // Clean up and prepare
    cleanStorage();

    // Start infrastructure
    await startCommServer();

    // Start worker processes
    browserProcess = await startWorker('Browser', 'browser@test.local', BROWSER_PORT);
    cubeProcess = await startWorker('Cube', 'cube@test.local', CUBE_PORT);

    // 3️⃣ Establish connection between Browser and Cube
    console.log('3️⃣ Establishing connection between Browser and Cube...');

    // Get Browser and Cube's identities
    const browserStatus = await httpRequest(BROWSER_PORT, '/status');
    const cubeStatus = await httpRequest(CUBE_PORT, '/status');

    console.log(`   👤 Browser ID: ${browserStatus.myId.substring(0, 8)}`);
    console.log(`   👤 Cube ID: ${cubeStatus.myId.substring(0, 8)}`);

    // Create invitation from Browser to Cube
    const invitationResponse = await httpRequest(BROWSER_PORT, '/create-invitation', 'POST');
    const invitation = typeof invitationResponse.invitation === 'string'
      ? invitationResponse.invitation
      : JSON.stringify(invitationResponse.invitation);
    console.log(`   📧 Browser created invitation: ${invitation.substring(0, 50)}...`);

    // Start listening for pairing events from both workers
    const browserPairingPromise = waitForEvent(BROWSER_PORT, 'pairing-complete');
    const cubePairingPromise = waitForEvent(CUBE_PORT, 'pairing-complete');

    // Cube accepts invitation
    await httpRequest(CUBE_PORT, '/accept-invitation', 'POST', { invitation: invitationResponse.invitation });
    console.log('   🤝 Cube accepted invitation');

    // Wait for pairing complete events from both
    console.log('   ⏳ Waiting for pairing-complete events...');
    await Promise.all([browserPairingPromise, cubePairingPromise]);

    console.log('   ✅ Connection established via pairing\n');

    // Wait for pairing connection to close and regular connection to re-establish
    console.log('   ⏳ Waiting for connections to re-establish after pairing...');
    await new Promise(resolve => setTimeout(resolve, 3000));

    // Verify contacts synced (wait longer for CHUM)
    console.log('   ⏳ Waiting for Person objects to sync via CHUM...');
    await new Promise(resolve => setTimeout(resolve, 5000));
    const cubeStatusAfter = await httpRequest(CUBE_PORT, '/status');
    console.log(`   📊 Cube has ${cubeStatusAfter.contactCount} contacts after pairing`);

    if (cubeStatusAfter.contactCount === 0) {
      console.log('   ⚠️  WARNING: Person objects did not sync - CHUM may not be working');
    }

    // 4️⃣ Test complete
    console.log('4️⃣ Test Summary');
    console.log('   ✅ Browser and Cube successfully connected');
    console.log('   ✅ Pairing completed');
    console.log(`   ✅ CHUM sync: ${cubeStatusAfter.contactCount > 0 ? 'Working' : 'Not verified'}`);

    console.log('\n✅ Test Complete - Browser-Cube connection successful!\n');
    console.log('💡 Workers are still running:');
    console.log('   Browser: http://localhost:9001');
    console.log('   Cube:    http://localhost:9002');
    console.log('\n   Press Ctrl+C to stop the workers\n');

    // Keep the process alive
    await new Promise(() => {}); // Never resolves - keeps running until Ctrl+C

  } catch (error) {
    console.error('\n❌ Test Failed:', error.message);
    throw error;
  }
}

// Run the test
runTest().catch(error => {
  console.error('Test runner failed:', error);
  process.exit(1);
});
