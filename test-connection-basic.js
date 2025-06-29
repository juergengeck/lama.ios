#!/usr/bin/env node

/**
 * Basic CommServer connection test using lama's actual initialization flow
 * This script mimics what happens in the lama app during login
 */

const { WebSocket } = require('ws');

console.log('🧪 Basic CommServer Connection Test');
console.log('==================================');

async function testBasicConnection() {
    try {
        console.log('\n📋 Test 1: Basic WebSocket Connection');
        console.log('------------------------------------');
        
        return new Promise((resolve, reject) => {
            const ws = new WebSocket('wss://comm10.dev.refinio.one');
            let messageCount = 0;
            let connectionStartTime = Date.now();
            
            ws.on('open', () => {
                console.log('✅ WebSocket connected to CommServer');
                console.log('🕐 Connection established in:', Date.now() - connectionStartTime, 'ms');
                
                // Create a proper hex string (64 chars = 32 bytes for a public key)
                const testPublicKeyHex = '1234567890abcdef'.repeat(4); // 64 character hex string
                
                // Send correct message format matching one.models protocol
                const testMessage = {
                    command: 'register',  // ✅ Fixed: use 'command' not 'type'
                    publicKey: testPublicKeyHex  // ✅ Fixed: proper hex string format
                };
                
                console.log('📤 Sending corrected register message...');
                console.log('🔍 Message format:', JSON.stringify(testMessage, null, 2));
                ws.send(JSON.stringify(testMessage));
                
                // Set timeout to close connection after 10 seconds
                setTimeout(() => {
                    console.log('⏰ Closing connection after 10 seconds...');
                    ws.close();
                }, 10000);
            });
            
            ws.on('message', (data) => {
                messageCount++;
                console.log(`📥 Message ${messageCount}:`, data.toString());
                
                // Try to parse as JSON
                try {
                    const message = JSON.parse(data.toString());
                    console.log('✅ Parsed message command:', message.command);
                    
                    if (message.command === 'authentication_request') {
                        console.log('🔍 Authentication challenge length:', message.challenge?.length);
                        console.log('🔍 Challenge preview:', message.challenge?.slice(0, 32) + '...');
                        console.log('🎉 SUCCESS: CommServer accepted our register message and sent challenge!');
                    }
                } catch (error) {
                    console.log('🔍 Non-JSON message or parsing error:', error.message);
                }
            });
            
            ws.on('error', (error) => {
                console.error('❌ WebSocket error:', error.message);
                reject(error);
            });
            
            ws.on('close', (code, reason) => {
                const duration = Date.now() - connectionStartTime;
                console.log(`🔌 WebSocket closed after ${duration}ms`);
                console.log(`🔌 Close code: ${code}`);
                console.log(`🔌 Close reason: ${reason || 'No reason provided'}`);
                console.log(`📊 Total messages received: ${messageCount}`);
                
                if (messageCount > 0) {
                    console.log('✅ CommServer is responding to connections');
                    resolve();
                } else {
                    console.log('❌ No messages received from CommServer');
                    reject(new Error('No response from CommServer'));
                }
            });
        });
        
    } catch (error) {
        console.error('\n❌ Connection test failed:', error);
        console.error('Error details:', error.message);
        throw error;
    }
}

async function testConnectionWithPing() {
    console.log('\n📋 Test 2: Connection with Ping/Pong');
    console.log('-----------------------------------');
    
    return new Promise((resolve, reject) => {
        const ws = new WebSocket('wss://comm10.dev.refinio.one');
        let pingCount = 0;
        let pongCount = 0;
        
        ws.on('open', () => {
            console.log('✅ WebSocket connected');
            
            // Send ping every 2 seconds
            const pingInterval = setInterval(() => {
                if (ws.readyState === WebSocket.OPEN) {
                    pingCount++;
                    console.log(`📤 Sending ping ${pingCount}...`);
                    ws.ping();
                } else {
                    clearInterval(pingInterval);
                }
            }, 2000);
            
            // Close after 15 seconds
            setTimeout(() => {
                clearInterval(pingInterval);
                console.log('⏰ Closing connection...');
                ws.close();
            }, 15000);
        });
        
        ws.on('pong', () => {
            pongCount++;
            console.log(`📥 Received pong ${pongCount}`);
        });
        
        ws.on('message', (data) => {
            const message = data.toString();
            if (message === 'ping') {
                console.log('📥 Received ping from server, sending pong...');
                ws.send('pong');
            } else {
                console.log('📥 Other message:', message);
            }
        });
        
        ws.on('close', (code, reason) => {
            console.log(`🔌 Connection closed: ${code} ${reason}`);
            console.log(`📊 Pings sent: ${pingCount}, Pongs received: ${pongCount}`);
            
            if (pongCount > 0) {
                console.log('✅ Ping/Pong working correctly');
                resolve();
            } else {
                console.log('❌ No pongs received');
                reject(new Error('Ping/Pong failed'));
            }
        });
        
        ws.on('error', (error) => {
            console.error('❌ WebSocket error:', error);
            reject(error);
        });
    });
}

// Run tests
async function runTests() {
    try {
        await testBasicConnection();
        await testConnectionWithPing();
        
        console.log('\n🎉 All basic connection tests passed!');
        console.log('✅ WebSocket connection: OK');
        console.log('✅ CommServer response: OK');
        console.log('✅ Ping/Pong protocol: OK');
        console.log('\n💡 Next step: Test with real one.models authentication in the lama app');
        
    } catch (error) {
        console.error('\n❌ Basic connection tests failed:', error);
        console.error('\n🔍 This suggests the issue is at the WebSocket level, not authentication');
        process.exit(1);
    }
}

runTests(); 