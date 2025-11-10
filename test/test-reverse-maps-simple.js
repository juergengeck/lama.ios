#!/usr/bin/env node
import { WebSocket } from 'ws';
import fs from 'fs';

global.WebSocket = WebSocket;

const STORAGE_DIR = '/tmp/test-reverse-maps';

// Clean and create storage
if (fs.existsSync(STORAGE_DIR)) {
  fs.rmSync(STORAGE_DIR, { recursive: true });
}
fs.mkdirSync(STORAGE_DIR, { recursive: true });

// Initialize ONE
await import('@refinio/one.core/lib/system/load-nodejs.js');
const { initInstance } = await import('@refinio/one.core/lib/instance.js');
const { setBaseDirOrName } = await import('@refinio/one.core/lib/system/storage-base.js');
const { storeUnversionedObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
const { default: RecipesStable } = await import('@refinio/one.models/lib/recipes/recipes-stable.js');

setBaseDirOrName(STORAGE_DIR);

console.log('🚀 Initializing ONE instance...');
const instance = await initInstance({
  name: 'test',
  email: 'test@example.com',  
  secret: 'test',
  initialRecipes: RecipesStable
});

console.log('👤 Person ID:', instance.personId.substring(0, 16) + '...');

// Create HashGroup with 3 members
const hashGroup = {
  $type$: 'HashGroup',
  members: [instance.personId, 'a'.repeat(64), 'b'.repeat(64)]
};

console.log('📦 Creating HashGroup...');
const result = await storeUnversionedObject(hashGroup);
console.log('✅ HashGroup created:', result.hash.substring(0, 16) + '...');
console.log('   Status:', result.status);

// Check for reverse map files
const files = fs.readdirSync(STORAGE_DIR + '/reverse-maps');
console.log('\n📁 Total reverse map files:', files.length);

const hashGroupMaps = files.filter(f => f.includes('HashGroup'));
console.log('🔍 HashGroup reverse maps:', hashGroupMaps.length);
if (hashGroupMaps.length > 0) {
  hashGroupMaps.forEach(f => console.log('  -', f.substring(0, 40) + '...'));
} else {
  console.log('   ❌ NO HashGroup reverse maps found!');
  console.log('   Sample files:', files.slice(0, 3).map(f => f.substring(0, 50)));
}

process.exit(0);
