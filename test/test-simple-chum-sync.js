/**
 * Simple CHUM Sync Test
 *
 * Tests the most basic CHUM sync scenario:
 * 1. Alice creates ONE Group
 * 2. Alice creates ONE AffirmationCertificate for that Group
 * 3. Alice grants Bob access to both
 * 4. Verify Bob receives them via CHUM (no manual channel posting)
 */

import { fork } from 'child_process';
import { setTimeout as wait } from 'timers/promises';

const ALICE_PORT = 8201;
const BOB_PORT = 8202;
const COMM_SERVER_PORT = 8200;

async function httpRequest(port, path, method = 'GET', body = null) {
  const http = await import('http');

  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port,
      path,
      method,
      headers: body ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(JSON.stringify(body))
      } : {}
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runTest() {
  console.log('🧪 Simple CHUM Sync Test\n');
  console.log('=' .repeat(70));

  let commServer, aliceWorker, bobWorker;

  try {
    // 1️⃣ Start CommServer
    console.log('1️⃣ Starting CommServer...');
    commServer = fork('node_modules/@refinio/one.models/lib/misc/ConnectionEstablishment/CommServer.js',
      ['--port', COMM_SERVER_PORT.toString()],
      { silent: true }
    );
    await wait(2000);
    console.log(`   ✅ CommServer started on localhost:${COMM_SERVER_PORT}\n`);

    // 2️⃣ Start Alice
    console.log('2️⃣ Starting Alice...');
    aliceWorker = fork('test-simple-worker.js', [ALICE_PORT.toString(), 'alice@test.com', 'Alice']);
    await wait(3000);
    const aliceStatus = await httpRequest(ALICE_PORT, '/status');
    console.log(`   ✅ Alice ready - PersonID: ${aliceStatus.myId.substring(0, 8)}...\n`);

    // 3️⃣ Start Bob
    console.log('3️⃣ Starting Bob...');
    bobWorker = fork('test-simple-worker.js', [BOB_PORT.toString(), 'bob@test.com', 'Bob']);
    await wait(3000);
    const bobStatus = await httpRequest(BOB_PORT, '/status');
    console.log(`   ✅ Bob ready - PersonID: ${bobStatus.myId.substring(0, 8)}...\n`);

    // 4️⃣ Pair Alice and Bob
    console.log('4️⃣ Pairing Alice and Bob...');
    const inviteResponse = await httpRequest(ALICE_PORT, '/create-invite', 'POST');
    await httpRequest(BOB_PORT, '/accept-invite', 'POST', { inviteUrl: inviteResponse.inviteUrl });
    await wait(5000); // Wait for pairing + CHUM connection

    const bobContactsAfter = await httpRequest(BOB_PORT, '/contacts');
    console.log(`   ✅ Pairing complete - Bob has ${bobContactsAfter.contacts.length} contact(s)\n`);

    // 5️⃣ Alice creates Group + Certificate
    console.log('5️⃣ Alice creates Group with Certificate...');
    const groupResponse = await httpRequest(ALICE_PORT, '/create-group-simple', 'POST', {
      person: [aliceStatus.myId, bobStatus.myId]
    });

    console.log(`   📦 Group: ${groupResponse.groupIdHash.substring(0, 8)}`);
    console.log(`   📜 Certificate: ${groupResponse.certificateHash.substring(0, 8)}`);
    console.log(`   ✅ Access granted to Bob\n`);

    // 6️⃣ Wait for CHUM sync
    console.log('6️⃣ Waiting for CHUM to sync objects...');
    await wait(10000);

    // 7️⃣ Verify Bob received the objects
    console.log('7️⃣ Verifying Bob received objects via CHUM...');
    const bobVerify = await httpRequest(BOB_PORT, '/verify-objects', 'POST', {
      groupIdHash: groupResponse.groupIdHash,
      certificateHash: groupResponse.certificateHash
    });

    if (bobVerify.hasGroup && bobVerify.hasCertificate) {
      console.log(`   ✅ Bob received Group: ${bobVerify.hasGroup}`);
      console.log(`   ✅ Bob received Certificate: ${bobVerify.hasCertificate}`);
      console.log('\n✅ TEST PASSED: Objects synced via CHUM successfully!');
    } else {
      console.log(`   ❌ Bob missing Group: ${!bobVerify.hasGroup}`);
      console.log(`   ❌ Bob missing Certificate: ${!bobVerify.hasCertificate}`);
      console.log('\n❌ TEST FAILED: Objects did not sync');
    }

  } catch (error) {
    console.error('\n❌ TEST FAILED:', error.message);
    throw error;
  } finally {
    // Cleanup
    if (aliceWorker) aliceWorker.kill();
    if (bobWorker) bobWorker.kill();
    if (commServer) commServer.kill();
  }
}

runTest().catch(console.error);
