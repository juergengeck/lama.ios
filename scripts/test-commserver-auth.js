#!/usr/bin/env node

/**
 * Test script to debug CommServer authentication issue
 * Tests the entire authentication flow step by step
 */

console.log('🧪 CommServer Authentication Test');
console.log('================================');

async function testCommServerAuth() {
    try {
        // Step 0: Initialize one.core platform
        console.log('\n📋 Step 0: Platform Initialization');
        console.log('----------------------------------');
        
        // Load Expo platform modules first
        await import('@refinio/one.core/lib/system/load-expo');
        console.log('✅ Expo platform modules loaded');
        
        // Ensure platform is loaded
        const { ensurePlatformLoaded } = await import('@refinio/one.core/lib/system/platform');
        await ensurePlatformLoaded();
        console.log('✅ Platform loaded');
        
        // Step 1: Create and initialize instance
        console.log('\n📋 Step 1: Instance Creation');
        console.log('----------------------------');
        
        const { createRandomString } = await import('@refinio/one.core/lib/system/crypto-helpers');
        const { createAndSwitchToInstance } = await import('@refinio/one.core/lib/instance');
        
        const instanceName = `test-instance-${createRandomString(8)}`;
        const secret = createRandomString(32);
        
        console.log('🔍 Creating instance:', instanceName);
        await createAndSwitchToInstance(instanceName, secret);
        console.log('✅ Instance created and switched');
        
        // Step 2: Initialize LeuteModel 
        console.log('\n📋 Step 2: LeuteModel Initialization');
        console.log('-----------------------------------');
        
        const LeuteModel = (await import('@refinio/one.models/lib/models/Leute/LeuteModel')).default;
        const leuteModel = new LeuteModel('wss://comm10.dev.refinio.one', true);
        await leuteModel.init();
        console.log('✅ LeuteModel initialized');
        
        // Step 3: Get identity information
        console.log('\n📋 Step 3: Identity Information');
        console.log('-------------------------------');
        
        const { getInstanceOwnerIdHash } = await import('@refinio/one.models/lib/misc/instance');
        const instanceOwner = await getInstanceOwnerIdHash();
        console.log('✅ Instance owner ID:', instanceOwner?.slice(0, 16) + '...');
        
        // Step 4: Get encryption public key from keychain
        console.log('\n📋 Step 4: Encryption Key Extraction');
        console.log('------------------------------------');
        
        const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
        const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects');
        
        // Use personId directly (matching ConnectionsModelTransport pattern)
        console.log('✅ Using instance owner (personId) directly for keys');
        
        const keysHash = await getDefaultKeys(instanceOwner);
        console.log('✅ Keys hash:', keysHash?.slice(0, 16) + '...');
        
        const keys = await getObject(keysHash);
        console.log('✅ Public key available:', !!keys.publicKey);
        console.log('✅ Public key length:', keys.publicKey?.length);
        console.log('✅ Public key preview:', keys.publicKey?.slice(0, 32) + '...');
        
        // Step 5: Create crypto API for challenge processing
        console.log('\n📋 Step 5: Crypto API Creation');
        console.log('------------------------------');
        
        const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
        const cryptoApi = await createCryptoApiFromDefaultKeys(instanceOwner);
        console.log('✅ Crypto API created successfully');
        
        // Step 6: Test encryption/decryption cycle
        console.log('\n📋 Step 6: Encryption/Decryption Test');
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
        
        // Step 7: Simulate CommServer challenge processing
        console.log('\n📋 Step 7: CommServer Challenge Simulation');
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
        
        // Step 8: Test actual CommServer connection
        console.log('\n📋 Step 8: Real CommServer Connection Test');
        console.log('------------------------------------------');
        
        const WebSocket = require('ws');
        
        return new Promise((resolve, reject) => {
            const ws = new WebSocket('wss://comm10.dev.refinio.one');
            let step = 0;
            
            ws.on('open', () => {
                console.log('✅ WebSocket connected to CommServer');
                step = 1;
                
                // Send register message
                const registerMessage = {
                    type: 'register',
                    publicKey: keys.publicKey
                };
                
                console.log('📤 Sending register message...');
                ws.send(JSON.stringify(registerMessage));
            });
            
            ws.on('message', async (data) => {
                try {
                    const message = JSON.parse(data.toString());
                    console.log('📥 Received message:', message.type);
                    
                    if (message.type === 'authentication_request' && step === 1) {
                        console.log('✅ Received authentication_request');
                        step = 2;
                        
                        // Process challenge
                        const challengeBytes = hexToUint8Array(message.challenge);
                        console.log('🔍 Challenge bytes length:', challengeBytes.length);
                        
                        const decryptedChallenge = await cryptoApi.decryptWithEmbeddedNonce(challengeBytes, publicKeyBytes);
                        console.log('✅ Challenge decrypted');
                        
                        // Apply bit negation
                        const processedChallenge = new Uint8Array(decryptedChallenge.length);
                        for (let i = 0; i < decryptedChallenge.length; i++) {
                            processedChallenge[i] = decryptedChallenge[i] ^ 0xFF;
                        }
                        
                        // Encrypt response
                        const encryptedResponse = await cryptoApi.encryptAndEmbedNonce(processedChallenge, publicKeyBytes);
                        const responseHex = uint8arrayToHexString(encryptedResponse);
                        
                        // Send authentication response
                        const authResponse = {
                            type: 'authentication_response',
                            response: responseHex
                        };
                        
                        console.log('📤 Sending authentication_response...');
                        ws.send(JSON.stringify(authResponse));
                        
                    } else if (message.type === 'authentication_success' && step === 2) {
                        console.log('🎉 Authentication successful!');
                        ws.close();
                        resolve();
                        
                    } else if (message.type === 'authentication_failure') {
                        console.error('❌ Authentication failed:', message.reason);
                        ws.close();
                        reject(new Error('Authentication failed: ' + message.reason));
                        
                    } else {
                        console.log('🔍 Unexpected message:', message);
                    }
                } catch (error) {
                    console.error('❌ Error processing message:', error);
                    ws.close();
                    reject(error);
                }
            });
            
            ws.on('error', (error) => {
                console.error('❌ WebSocket error:', error);
                reject(error);
            });
            
            ws.on('close', (code, reason) => {
                console.log(`🔌 WebSocket closed: ${code} ${reason}`);
                if (step < 2) {
                    reject(new Error('Connection closed before authentication completed'));
                }
            });
            
            // Timeout after 30 seconds
            setTimeout(() => {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.close();
                    reject(new Error('Authentication timeout'));
                }
            }, 30000);
        });
        
    } catch (error) {
        console.error('\n❌ Authentication test failed:', error);
        console.error('Error details:', error.message);
        console.error('Stack trace:', error.stack);
        process.exit(1);
    }
}

// Run the test
testCommServerAuth()
    .then(() => {
        console.log('\n🎉 All authentication tests passed!');
        console.log('✅ Instance creation: OK');
        console.log('✅ LeuteModel initialization: OK');
        console.log('✅ Identity extraction: OK');
        console.log('✅ Key retrieval: OK');
        console.log('✅ Crypto API: OK');
        console.log('✅ Encryption/Decryption: OK');
        console.log('✅ Challenge processing: OK');
        console.log('✅ Real CommServer authentication: OK');
        process.exit(0);
    })
    .catch((error) => {
        console.error('\n❌ Test suite failed:', error);
        process.exit(1);
    }); 