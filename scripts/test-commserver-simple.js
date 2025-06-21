#!/usr/bin/env node

/**
 * Simple test to check CommServer registration status
 */

const WebSocket = require('ws');

console.log('🧪 Simple CommServer Registration Test');
console.log('=====================================');

const COMMSERVER_URL = 'wss://comm10.dev.refinio.one';

function testCommServerConnection() {
    return new Promise((resolve, reject) => {
        console.log('\n📋 Connecting to CommServer:', COMMSERVER_URL);
        
        const ws = new WebSocket(COMMSERVER_URL);
        let responseReceived = false;
        
        ws.on('open', () => {
            console.log('✅ WebSocket connection established');
            
            // Send a test registration message with valid hex format
            // CommServer expects a valid hex string (even number of characters)
            const testMessage = {
                command: 'register',
                publicKey: '196783f96c9ab6e5514dc53538f4a298d8a7044b455645f2e17a18c92ca7350a', // Valid 64-char hex
                listening: true
            };
            
            console.log('📤 Sending test registration:', testMessage);
            ws.send(JSON.stringify(testMessage));
            
            // Set timeout to close connection if no response
            setTimeout(() => {
                if (!responseReceived) {
                    console.log('⏰ No response received within 5 seconds');
                    ws.close();
                    resolve('no_response');
                }
            }, 5000);
        });
        
        ws.on('message', (data) => {
            responseReceived = true;
            console.log('📥 Received message from CommServer:');
            
            try {
                const message = JSON.parse(data.toString());
                console.log('   Command:', message.command);
                console.log('   Full message:', message);
                
                if (message.command === 'authentication_request') {
                    console.log('✅ CommServer responded with authentication request - registration acknowledged');
                    console.log('   Challenge length:', message.challenge?.length);
                    console.log('   CommServer public key:', message.publicKey?.slice(0, 16) + '...');
                    ws.close();
                    resolve('auth_request_received');
                } else {
                    console.log('ℹ️ Received other message type:', message.command);
                    ws.close();
                    resolve('other_message');
                }
            } catch (error) {
                console.error('❌ Failed to parse message:', error);
                console.log('   Raw data:', data.toString());
                ws.close();
                resolve('parse_error');
            }
        });
        
        ws.on('error', (error) => {
            console.error('❌ WebSocket error:', error.message);
            reject(error);
        });
        
        ws.on('close', (code, reason) => {
            console.log('🔴 WebSocket closed:', code, reason?.toString() || 'No reason');
            if (!responseReceived) {
                resolve('connection_closed');
            }
        });
    });
}

async function runTest() {
    try {
        const result = await testCommServerConnection();
        console.log('\n🏁 Test Result:', result);
        
        switch (result) {
            case 'auth_request_received':
                console.log('✅ SUCCESS: CommServer recognized the registration and sent authentication challenge');
                break;
            case 'no_response':
                console.log('❌ ISSUE: CommServer did not respond to registration - might be ignoring us');
                break;
            case 'other_message':
                console.log('⚠️ UNEXPECTED: CommServer sent a different message type');
                break;
            case 'connection_closed':
                console.log('❌ ISSUE: Connection closed without response');
                break;
            case 'parse_error':
                console.log('❌ ISSUE: Could not parse CommServer response');
                break;
        }
        
    } catch (error) {
        console.error('\n❌ Test failed:', error.message);
    }
}

runTest(); 