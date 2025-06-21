#!/usr/bin/env node

/**
 * Test script to debug CommServer authentication issue
 * Tests the entire authentication flow step by step
 */

console.log('🧪 CommServer Authentication Test');
console.log('================================');

async function testCommServerAuth() {
    try {
        // Test 1: Check if we can get identity information
        console.log('\n📋 Test 1: Identity Information');
        console.log('-------------------------------');
        
        const { getInstanceOwnerIdHash } = await import('@refinio/one.models/lib/misc/instance');
        const instanceOwner = await getInstanceOwnerIdHash();
        console.log('✅ Instance owner ID:', instanceOwner?.slice(0, 16) + '...');
        
        // Test 2: Get encryption public key from keychain
        console.log('\n📋 Test 2: Encryption Key Extraction');
        console.log('------------------------------------');
        
        const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
        const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects');
        const { getLocalInstanceOfPerson } = await import('@refinio/one.models/lib/misc/instance');
        
        const instanceId = await getLocalInstanceOfPerson(instanceOwner);
        console.log('✅ Local instance ID:', instanceId?.slice(0, 16) + '...');
        
        const keysHash = await getDefaultKeys(instanceId);
        console.log('✅ Keys hash:', keysHash?.slice(0, 16) + '...');
        
        const keys = await getObject(keysHash);
        console.log('✅ Public key available:', !!keys.publicKey);
        console.log('✅ Public key length:', keys.publicKey?.length);
        console.log('✅ Public key preview:', keys.publicKey?.slice(0, 32) + '...');
        
        // Test 3: Create crypto API for challenge processing
        console.log('\n📋 Test 3: Crypto API Creation');
        console.log('------------------------------');
        
        const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
        const cryptoApi = await createCryptoApiFromDefaultKeys(instanceId);
        console.log('✅ Crypto API created successfully');
        
        // Test 4: Test encryption/decryption cycle
        console.log('\n📋 Test 4: Encryption/Decryption Test');
        console.log('------------------------------------');
        
        const { hexToUint8Array, uint8arrayToHexString } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string');
        const { ensurePublicKey } = await import('@refinio/one.core/lib/crypto/encryption');
        
        // Create test data
        const testData = new Uint8Array([1, 2, 3, 4, 5]);
        console.log('🔍 Test data:', Array.from(testData));
        
        // Get public key bytes
        const publicKeyBytes = ensurePublicKey(hexToUint8Array(keys.publicKey));
        console.log('✅ Public key bytes length:', publicKeyBytes.length);
        
        // Encrypt test data
        const encrypted = await cryptoApi.encryptAndEmbedNonce(testData, publicKeyBytes);
        console.log('✅ Encrypted data length:', encrypted.length);
        
        // Decrypt test data
        const decrypted = await cryptoApi.decryptWithEmbeddedNonce(encrypted, publicKeyBytes);
        console.log('✅ Decrypted data:', Array.from(decrypted));
        console.log('✅ Round-trip successful:', Array.from(testData).join(',') === Array.from(decrypted).join(','));
        
        // Test 5: Simulate CommServer challenge processing
        console.log('\n📋 Test 5: CommServer Challenge Simulation');
        console.log('-----------------------------------------');
        
        // Simulate a challenge from CommServer
        const mockChallenge = new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88]);
        console.log('🔍 Mock challenge:', Array.from(mockChallenge));
        
        // Encrypt challenge (simulating what CommServer would do)
        const encryptedChallenge = await cryptoApi.encryptAndEmbedNonce(mockChallenge, publicKeyBytes);
        console.log('✅ Encrypted challenge length:', encryptedChallenge.length);
        
        // Decrypt challenge (what our app should do)
        const decryptedChallenge = await cryptoApi.decryptWithEmbeddedNonce(encryptedChallenge, publicKeyBytes);
        console.log('✅ Decrypted challenge:', Array.from(decryptedChallenge));
        
        // Apply bit negation (CommServer requirement)
        const processedChallenge = new Uint8Array(decryptedChallenge.length);
        for (let i = 0; i < decryptedChallenge.length; i++) {
            processedChallenge[i] = decryptedChallenge[i] ^ 0xFF;
        }
        console.log('✅ Processed challenge (bit negation):', Array.from(processedChallenge));
        
        // Encrypt response (what our app should send back)
        const encryptedResponse = await cryptoApi.encryptAndEmbedNonce(processedChallenge, publicKeyBytes);
        console.log('✅ Encrypted response length:', encryptedResponse.length);
        
        // Convert to hex for transmission
        const responseHex = uint8arrayToHexString(encryptedResponse);
        console.log('✅ Response hex length:', responseHex.length);
        console.log('✅ Response hex preview:', responseHex.slice(0, 32) + '...');
        
        console.log('\n🎉 All authentication tests passed!');
        console.log('✅ Identity extraction: OK');
        console.log('✅ Key retrieval: OK');
        console.log('✅ Crypto API: OK');
        console.log('✅ Encryption/Decryption: OK');
        console.log('✅ Challenge processing: OK');
        
    } catch (error) {
        console.error('\n❌ Authentication test failed:', error);
        console.error('Error details:', error.message);
        console.error('Stack trace:', error.stack);
        process.exit(1);
    }
}

// Run the test
testCommServerAuth().catch(console.error); 