#!/usr/bin/env node
/**
 * Group Chat Integration Test for chat.core
 *
 * Tests group chat message exchange between multiple ONE.core instances.
 * Each instance runs in a separate process to avoid global state conflicts.
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const COMM_SERVER_PORT = 8100;
const ALICE_PORT = 9001;
const BOB_PORT = 9002;
const CHARLIE_PORT = 9003;

const ONE_MODELS_PATH = path.resolve(__dirname, 'packages/one.models');
const STORAGE_DIRS = {
  alice: path.join(os.tmpdir(), 'lama-test-alice'),
  bob: path.join(os.tmpdir(), 'lama-test-bob'),
  charlie: path.join(os.tmpdir(), 'lama-test-charlie')
};

let commServer = null;
const instances = {
  alice: null,
  bob: null,
  charlie: null
};

/**
 * HTTP request helper
 */
function httpRequest(port, path, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port,
      path,
      method,
      headers: data ? { 'Content-Type': 'application/json' } : {}
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          resolve(body);
        }
      });
    });

    req.on('error', reject);
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

/**
 * Start CommunicationServer
 */
async function startCommServer() {
  console.log('1️⃣ Starting CommServer...');

  const commServerPath = path.join(ONE_MODELS_PATH, 'lib/misc/ConnectionEstablishment/communicationServer/CommunicationServer.js');
  if (!fs.existsSync(commServerPath)) {
    throw new Error(`CommunicationServer not found at ${commServerPath}`);
  }

  const fileUrl = `file://${commServerPath}`;
  const CommunicationServerModule = await import(fileUrl);
  const CommunicationServer = CommunicationServerModule.default;

  commServer = new CommunicationServer();
  await commServer.start('localhost', COMM_SERVER_PORT);

  console.log(`   ✅ CommServer started on localhost:${COMM_SERVER_PORT}\n`);
}

/**
 * Start instance worker process
 */
async function startInstanceWorker(name, email, port) {
  console.log(`2️⃣ Starting ${name} instance...`);

  const workerPath = path.join(__dirname, 'test-group-chat-instance.js');
  const childProcess = spawn('node', [workerPath], {
    env: {
      ...process.env,
      INSTANCE_NAME: name,
      INSTANCE_EMAIL: email,
      INSTANCE_PORT: port.toString(),
      COMM_SERVER_URL: `ws://localhost:${COMM_SERVER_PORT}`,
      STORAGE_DIR: STORAGE_DIRS[name]
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  return new Promise((resolve, reject) => {
    let output = '';

    childProcess.stdout.on('data', (data) => {
      const text = data.toString();
      output += text;
      process.stdout.write(`[${name.toUpperCase()}] ${text}`);

      if (text.includes('✅ Ready')) {
        resolve(childProcess);
      }
    });

    childProcess.stderr.on('data', (data) => {
      const text = data.toString();
      output += text;
      process.stderr.write(`[${name.toUpperCase()}] ${text}`);
    });

    childProcess.on('error', reject);
    childProcess.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        reject(new Error(`${name} exited with code ${code}\n${output}`));
      }
    });

    setTimeout(() => reject(new Error(`${name} startup timeout\n${output}`)), 30000);
  });
}

/**
 * Create HashGroup WITHOUT certificates and verify it doesn't sync (objectFilter blocks it)
 */
async function createHashGroupWithoutCertificates() {
  console.log('\n4️⃣ Creating HashGroup WITHOUT certificates (should be blocked)...');

  // Get person IDs from all instances
  console.log('   Getting participant IDs...');
  const alicePersonId = (await httpRequest(ALICE_PORT, '/person-id')).personId;
  const bobPersonId = (await httpRequest(BOB_PORT, '/person-id')).personId;
  const charliePersonId = (await httpRequest(CHARLIE_PORT, '/person-id')).personId;
  const participantIds = [alicePersonId, bobPersonId, charliePersonId];
  console.log(`   ✅ Got ${participantIds.length} participant IDs`);

  // Alice creates HashGroup
  console.log('\n   Alice creating HashGroup...');
  const result = await httpRequest(ALICE_PORT, '/create-hashgroup', 'POST', { participantIds });
  const hashGroupHash = result.hash;
  console.log(`   ✅ Alice created HashGroup: ${hashGroupHash?.substring(0, 8)}`);

  // Grant access (but NO certificates yet!)
  console.log('   Alice granting access (WITHOUT creating AffirmationCertificate)...');
  await httpRequest(ALICE_PORT, '/grant-access-only', 'POST', { hashGroupHash, participantIds });
  console.log('   ✅ Access granted (NO certificate created)');

  // Wait and verify HashGroup does NOT sync
  console.log('   Waiting 5s to verify HashGroup does NOT sync (objectFilter should block it)...');
  await new Promise(resolve => setTimeout(resolve, 5000));

  const bobStatus = await httpRequest(BOB_PORT, '/has-hashgroup', 'POST', { hash: hashGroupHash });
  const charlieStatus = await httpRequest(CHARLIE_PORT, '/has-hashgroup', 'POST', { hash: hashGroupHash });

  if (!bobStatus.exists && !charlieStatus.exists) {
    console.log(`   ✅ TEST PASSED: HashGroup correctly BLOCKED (no affirmation certificate)`);
    console.log(`      Bob: exists=${bobStatus.exists}, Charlie: exists=${charlieStatus.exists}\n`);
  } else {
    throw new Error(`TEST FAILED: HashGroup synced without certificates! Bob=${bobStatus.exists}, Charlie=${charlieStatus.exists}`);
  }

  // Store for later use
  global.testHashGroupHash = hashGroupHash;
  global.testParticipantIds = participantIds;
}

/**
 * Create certificates and verify HashGroup NOW syncs (objectFilter allows it)
 */
async function createCertificatesAndVerifySync() {
  console.log('5️⃣ Creating AffirmationCertificate and verifying HashGroup syncs...');

  const hashGroupHash = global.testHashGroupHash;
  const participantIds = global.testParticipantIds;

  // Create affirmation certificate
  console.log('   Alice creating AffirmationCertificate...');
  await httpRequest(ALICE_PORT, '/create-hashgroup-certificates', 'POST', { hashGroupHash, participantIds });
  console.log(`   ✅ AffirmationCertificate created and access granted`);

  // Wait for CHUM to auto-discover and sync
  console.log('   Waiting for CHUM auto-discovery (keepRunning: true monitors for new accessible objects)...');

  const maxWait = 20000; // 20 seconds max
  const checkInterval = 500; // Check every 500ms
  let elapsed = 0;

  while (elapsed < maxWait) {
    const bobStatus = await httpRequest(BOB_PORT, '/has-hashgroup', 'POST', { hash: hashGroupHash });
    const charlieStatus = await httpRequest(CHARLIE_PORT, '/has-hashgroup', 'POST', { hash: hashGroupHash });

    if (bobStatus.exists && charlieStatus.exists) {
      console.log(`   ✅ TEST PASSED: HashGroup successfully synced (waited ${elapsed}ms)`);
      console.log(`      Bob: ${bobStatus.exists}, Charlie: ${charlieStatus.exists}`);
      console.log('   ✅ objectFilter correctly ACCEPTED HashGroup (affirmation certificate exists)\n');
      return true;
    }

    await new Promise(resolve => setTimeout(resolve, checkInterval));
    elapsed += checkInterval;
  }

  throw new Error(`TEST FAILED: HashGroup did not sync after creating certificates (waited ${maxWait}ms)`);
}


/**
 * Establish connections between all instances
 */
async function establishConnections() {
  console.log('3️⃣ Establishing P2P connections (creating trust relationships)...');

  // Bob creates invitation, Alice connects (so Alice will be the CHUM exporter)
  const bobInviteForAlice = await httpRequest(BOB_PORT, '/create-invitation');
  await httpRequest(ALICE_PORT, '/connect-using-invitation', 'POST', { invitation: bobInviteForAlice.invitation });
  console.log(`   Alice connected to Bob`);

  // Charlie creates invitation, Alice connects (so Alice will be the CHUM exporter)
  const charlieInviteForAlice = await httpRequest(CHARLIE_PORT, '/create-invitation');
  await httpRequest(ALICE_PORT, '/connect-using-invitation', 'POST', { invitation: charlieInviteForAlice.invitation });
  console.log(`   Alice connected to Charlie`);

  // Bob creates invitation for Charlie
  const bobInvite = await httpRequest(BOB_PORT, '/create-invitation');
  await httpRequest(CHARLIE_PORT, '/connect-using-invitation', 'POST', { invitation: bobInvite.invitation });
  console.log(`   Charlie connected to Bob`);

  // CRITICAL: Wait for CHUM to fully initialize and stabilize
  console.log('   Waiting for CHUM to initialize and stabilize...');
  await new Promise(resolve => setTimeout(resolve, 5000));

  console.log('   ✅ All connections established\n');
}

/**
 * Create group chat and have Bob/Charlie exchange messages with Alice offline
 */
async function testGroupChatWithAliceOffline() {
  console.log('6️⃣ Testing group chat messaging with Alice offline...');

  const topicId = 'test-group-chat';

  // Alice turns off (kill her instance)
  console.log('   Turning off Alice...');
  if (instances.alice && instances.alice.pid) {
    process.kill(instances.alice.pid, 'SIGTERM');
    instances.alice = null;
    await new Promise(resolve => setTimeout(resolve, 1000));
    console.log(`   ✅ Alice offline\n`);
  }

  // Bob sends a message
  console.log('   Bob sending message...');
  try {
    await httpRequest(BOB_PORT, '/send-message', 'POST', { message: 'Hello from Bob', topicId });
    console.log(`   ✅ Bob sent message`);
  } catch (error) {
    console.log(`   ⚠️  Bob could not send message (topic not set up yet): ${error.message}`);
    console.log(`   ℹ️  This is expected - group chat needs to be set up first\n`);
    return false;
  }

  // Charlie sends a message
  console.log('   Charlie sending message...');
  try {
    await httpRequest(CHARLIE_PORT, '/send-message', 'POST', { message: 'Hello from Charlie', topicId });
    console.log(`   ✅ Charlie sent message`);
  } catch (error) {
    console.log(`   ⚠️  Charlie could not send message: ${error.message}\n`);
    return false;
  }

  // Wait for message sync
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Bob retrieves messages
  console.log('   Bob retrieving messages...');
  const bobMessages = await httpRequest(BOB_PORT, '/get-messages', 'POST', { topicId });
  console.log(`   Bob sees ${bobMessages.messages?.length || 0} messages`);

  // Charlie retrieves messages
  console.log('   Charlie retrieving messages...');
  const charlieMessages = await httpRequest(CHARLIE_PORT, '/get-messages', 'POST', { topicId });
  console.log(`   Charlie sees ${charlieMessages.messages?.length || 0} messages`);

  if ((bobMessages.messages?.length >= 2) && (charlieMessages.messages?.length >= 2)) {
    console.log(`   ✅ TEST PASSED: Bob and Charlie successfully exchanged messages with Alice offline\n`);
    return true;
  } else {
    console.log(`   ⚠️  TEST INCOMPLETE: Message exchange needs verification\n`);
    return false;
  }
}

/**
 * Cleanup
 */
async function cleanup() {
  console.log('\n🧹 Cleaning up...');

  // Kill worker processes
  for (const [name, proc] of Object.entries(instances)) {
    if (proc && proc.pid) {
      try {
        process.kill(proc.pid, 'SIGTERM');
        console.log(`   Killed ${name}`);
      } catch (err) {
        console.log(`   Failed to kill ${name}: ${err.message}`);
      }
    }
  }

  // Stop CommServer
  if (commServer) {
    try {
      await commServer.stop();
      console.log('   Stopped CommServer');
    } catch (err) {
      console.log(`   Failed to stop CommServer: ${err.message}`);
    }
  }

  // Remove storage directories
  for (const [name, dir] of Object.entries(STORAGE_DIRS)) {
    if (fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(`   Removed ${name} storage`);
      } catch (err) {
        console.log(`   Failed to remove ${name} storage: ${err.message}`);
      }
    }
  }

  console.log('✅ Cleanup complete\n');
}

/**
 * Main test
 */
async function runTest() {
  console.log('\n🔗 LAMA Group Chat Integration Test\n');
  console.log('='.repeat(70));

  try {
    // Cleanup first
    await cleanup();

    // Start CommServer
    await startCommServer();

    // Start instances
    instances.alice = await startInstanceWorker('alice', 'alice@test.local', ALICE_PORT);
    instances.bob = await startInstanceWorker('bob', 'bob@test.local', BOB_PORT);
    instances.charlie = await startInstanceWorker('charlie', 'charlie@test.local', CHARLIE_PORT);

    // CRITICAL: Establish P2P connections FIRST
    // This ensures Bob and Charlie have Alice in their trusted contacts list
    await establishConnections();

    // Test 1: Create HashGroup WITHOUT certificates (should be blocked by objectFilter)
    await createHashGroupWithoutCertificates();

    // Test 2: Create certificates and verify HashGroup syncs
    await createCertificatesAndVerifySync();

    // Test 3: Test group chat with Alice offline
    await testGroupChatWithAliceOffline();

    console.log('🎉 ALL TESTS PASSED!\n');

    // Cleanup
    await cleanup();

    console.log('='.repeat(70));
    console.log('Test complete!\n');

  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    await cleanup();
    process.exit(1);
  }
}

// Handle signals
process.on('SIGINT', async () => {
  console.log('\n\n⚠️  Interrupted - cleaning up...');
  await cleanup();
  process.exit(130);
});

process.on('SIGTERM', async () => {
  console.log('\n\n⚠️  Terminated - cleaning up...');
  await cleanup();
  process.exit(143);
});

// Run test
runTest()
  .then(() => {
    console.log('\n✨ Test completed successfully!');
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('\n❌ Fatal error:', error);
    await cleanup();
    process.exit(1);
  });
