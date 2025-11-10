#!/usr/bin/env node
/**
 * Minimal test to check if CHUM works after pairing
 */

import { spawn } from 'child_process';

console.log('\n🔗 Testing CHUM after pairing\n');

// Start CommServer
const commServer = spawn('node', [
  'packages/one.models/lib/misc/ConnectionEstablishment/communicationServer/CommunicationServer.js',
  '8200'
], { stdio: 'inherit' });

// Wait for commserver
await new Promise(resolve => setTimeout(resolve, 2000));

// Start two instances
const alice = spawn('node', ['test-group-chat-instance.js'], {
  env: {
    ...process.env,
    INSTANCE_NAME: 'alice',
    INSTANCE_EMAIL: 'alice@test.local',
    INSTANCE_PORT: '9100',
    COMM_SERVER_URL: 'ws://localhost:8200',
    STORAGE_DIR: '/tmp/lama-chum-alice'
  },
  stdio: ['ignore', 'pipe', 'pipe']
});

const bob = spawn('node', ['test-group-chat-instance.js'], {
  env: {
    ...process.env,
    INSTANCE_NAME: 'bob',
    INSTANCE_EMAIL: 'bob@test.local',
    INSTANCE_PORT: '9101',
    COMM_SERVER_URL: 'ws://localhost:8200',
    STORAGE_DIR: '/tmp/lama-chum-bob'
  },
  stdio: ['ignore', 'pipe', 'pipe']
});

alice.stdout.on('data', d => process.stdout.write(`[ALICE] ${d}`));
alice.stderr.on('data', d => process.stderr.write(`[ALICE] ${d}`));
bob.stdout.on('data', d => process.stdout.write(`[BOB] ${d}`));
bob.stderr.on('data', d => process.stderr.write(`[BOB] ${d}`));

// Wait for ready
await new Promise(resolve => setTimeout(resolve, 5000));

console.log('\n1️⃣ Alice creates invitation...');
const inviteResp = await fetch('http://localhost:9100/create-invitation');
const { invitation } = await inviteResp.json();
console.log('✅ Invitation created');

console.log('\n2️⃣ Bob connects using invitation...');
await fetch('http://localhost:9101/connect-using-invitation', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ invitation })
});
console.log('✅ Pairing complete');

console.log('\n3️⃣ Waiting 5 seconds to observe CHUM behavior...');
await new Promise(resolve => setTimeout(resolve, 5000));

console.log('\n✅ Test complete - check logs for CHUM deadlock\n');

// Cleanup
commServer.kill();
alice.kill();
bob.kill();
