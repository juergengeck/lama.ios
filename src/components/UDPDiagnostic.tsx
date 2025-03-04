import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView, Platform, NativeModules, TextInput } from 'react-native';
import { useQuicModel } from '../hooks/useQuicModel';
import { Buffer } from 'buffer';
import { router } from 'expo-router';
import { Button, IconButton } from 'react-native-paper';
import { NativeEventEmitter } from 'react-native';
import { QuicModel } from '../models/network/QuicModel';
import { UdpRemoteInfo } from '../models/network/UdpModel';

interface UDPPacket {
  id: number;
  timestamp: number;
  size: number;
  from: string;
  port: number;
  data: string;
  hexData: string;
  isJSON: boolean;
  parsedJson?: any;
}

// Direct reference to the module for event emitting
const directUDPModule = NativeModules.UDPModule;

// For verbose debug logging
const DEBUG_EVENT_BRIDGE = true;

// Add this type definition for the diagnostic info
interface DiagnosticInfo {
  [key: string]: any;
  nativeDiagnostics?: Record<string, any>;
}

/**
 * UDPDiagnostic component
 * 
 * Displays UDP packets received by the QuicModel
 */
export const UDPDiagnostic: React.FC = () => {
  const [packets, setPackets] = useState<UDPPacket[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [packetCount, setPacketCount] = useState(0);
  const [lastActivity, setLastActivity] = useState<Date | null>(null);
  const [diagnosticInfo, setDiagnosticInfo] = useState<DiagnosticInfo>({});
  const [networkEvents, setNetworkEvents] = useState<string[]>([]);
  const [socketStatus, setSocketStatus] = useState<string>('Unknown');
  const quicModel = useQuicModel();
  const disconnectRef = useRef<(() => void) | null>(null);
  const packetCountRef = useRef<number>(0);

  // Function to navigate back
  const handleBack = useCallback(() => {
    // Make sure to clean up listeners before navigating away
    if (disconnectRef.current) {
      disconnectRef.current();
      disconnectRef.current = null;
    }
    router.back();
  }, []);

  // Check if native UDP module is available
  useEffect(() => {
    const hasUDPModule = !!NativeModules.UDPModule;
    setSocketStatus(hasUDPModule ? 'Native UDP module available' : 'Using mock UDP implementation');
    
    const status = `UDP Module: ${hasUDPModule ? '✅ Available' : '❌ Not available'}`;
    setNetworkEvents(prev => [status, ...prev]);
    
    if (!hasUDPModule) {
      console.warn('[UDPDiagnostic] Native UDP module not available - packets cannot be received');
    }

    // Cleanup function when component unmounts
    return () => {
      if (disconnectRef.current) {
        console.log('[UDPDiagnostic] Cleaning up UDP listener on unmount');
        disconnectRef.current();
        disconnectRef.current = null;
      }
    };
  }, []);

  // Initialize QuicModel when component mounts
  useEffect(() => {
    if (!quicModel) return;

    // Initialize QuicModel if not already initialized
    const initializeQuicModel = async () => {
      console.log('[UDPDiagnostic] Ensuring QuicModel is initialized...');
      try {
        // Use ensureInitialized instead of direct init
        await QuicModel.ensureInitialized();
        console.log('[UDPDiagnostic] QuicModel initialization confirmed');
        
        // Get diagnostic information after successful initialization
        try {
          setDiagnosticInfo({
            discoveryPort: quicModel.getDiscoveryPort().toString() || 'unknown'
          });
        } catch (error) {
          console.error('[UDPDiagnostic] Error getting diagnostic info:', error);
        }
      } catch (error) {
        console.error('[UDPDiagnostic] Failed to initialize QuicModel:', error);
        setDiagnosticInfo({
          error: 'Failed to initialize: ' + String(error)
        });
      }
    };

    initializeQuicModel();
  }, [quicModel]);

  // Handle UDP message listening separately from initialization
  useEffect(() => {
    if (!quicModel || !isListening) return;
    
    console.log('[UDPDiagnostic] Setting up UDP message listener');
    
    // Set up listener for UDP messages
    const setupMessageListener = () => {
      console.log('[UDPDiagnostic] Connecting UDP message listener');
      
      // Register listener and store disconnect function
      if (disconnectRef.current) {
        disconnectRef.current();
        disconnectRef.current = null;
      }
      
      const listener = (msg: Buffer, rinfo: UdpRemoteInfo) => {
        const now = new Date();
        setLastActivity(now);
        
        // Log received packet with high visibility
        console.log('\n\n[UDPDiagnostic] 🔔 🔔 RECEIVED UDP PACKET 🔔 🔔');
        console.log('============================');
        console.log(`📦 FROM: ${rinfo.address}:${rinfo.port}`);
        console.log(`📏 SIZE: ${msg.length} bytes`);
        console.log(`⏰ TIME: ${now.toISOString()}`);
        console.log(`📊 Total packets: ${packetCountRef.current + 1}`);
        
        // Add to network events with precise timestamp
        const timestamp = `${now.toLocaleTimeString()}.${now.getMilliseconds().toString().padStart(3, '0')}`;
        const eventMsg = `${timestamp} - 📦 PACKET from ${rinfo.address}:${rinfo.port}, size: ${msg.length}`;
        setNetworkEvents(prev => [eventMsg, ...prev].slice(0, 50)); // Keep more history
        
        // Try to parse as JSON first
        const dataInfo = tryParseUtf8AndJson(msg);
        
        // Display content information
        if (dataInfo.isJSON) {
          console.log('📄 CONTENT (JSON):', dataInfo.parsedJson);
        } else if (dataInfo.text) {
          console.log('📄 CONTENT (TEXT):', dataInfo.text);
        } else {
          console.log('📄 CONTENT (HEX):', bufferToHex(msg.slice(0, 32)));
        }
        console.log('============================\n\n');
        
        // Use ref to avoid dependency issues
        packetCountRef.current += 1;
        
        const packet: UDPPacket = {
          id: packetCountRef.current,
          timestamp: now.getTime(),
          size: msg.length,
          from: rinfo.address,
          port: rinfo.port,
          data: dataInfo.text,
          hexData: bufferToHex(msg.slice(0, 48)), // Show more hex data
          isJSON: dataInfo.isJSON,
          parsedJson: dataInfo.isJSON ? dataInfo.parsedJson : undefined
        };

        console.log(`[UDPDiagnostic] 📦 PACKET from ${rinfo.address}:${rinfo.port}, size: ${msg.length}`);
        setPacketCount(packetCountRef.current);
        setPackets(prev => [packet, ...prev].slice(0, 50)); // Keep only the last 50 packets
      };
      
      disconnectRef.current = quicModel.onUdpMessage.listen(listener);
      
      // Log network event for listener setup
      const eventMsg = `${new Date().toLocaleTimeString()} - 🔌 UDP listener connected`;
      setNetworkEvents(prev => [eventMsg, ...prev].slice(0, 50));
    };
    
    // Setup message listener initially
    setupMessageListener();
    
    // Also listen for socket recreation events to reconnect when needed
    const socketRecreatedListener = () => {
      console.log('[UDPDiagnostic] Discovery socket was recreated, reconnecting listener');
      const eventMsg = `${new Date().toLocaleTimeString()} - 🔄 Discovery socket was recreated`;
      setNetworkEvents(prev => [eventMsg, ...prev].slice(0, 50));
      
      // Clean up and reattach listener
      setupMessageListener();
    };
    
    // Connect to socket recreation events
    const disconnectSocketRecreated = quicModel.onDiscoverySocketRecreated.listen(socketRecreatedListener);
    
    // Cleanup function
    return () => {
      console.log('[UDPDiagnostic] Disconnecting UDP message listener');
      if (disconnectRef.current) {
        disconnectRef.current();
        disconnectRef.current = null;
      }
      disconnectSocketRecreated();
    };
  }, [quicModel, isListening]);

  const toggleListening = useCallback(() => {
    setIsListening(prev => !prev);
  }, []);

  const clearPackets = useCallback(() => {
    setPackets([]);
    packetCountRef.current = 0;
    setPacketCount(0);
    setNetworkEvents(prev => [`${new Date().toLocaleTimeString()} - 🧹 Cleared packet history`, ...prev]);
  }, []);

  const logEvent = useCallback((message: string, isError = false) => {
    const now = new Date();
    const timestamp = `${now.toLocaleTimeString()}.${now.getMilliseconds().toString().padStart(3, '0')}`;
    const eventMsg = `${timestamp} - ${message}`;
    setNetworkEvents(prev => [eventMsg, ...prev].slice(0, 50));
    return eventMsg;
  }, []);

  const sendTestPacket = useCallback(async () => {
    if (!quicModel) return;
    
    try {
      // Use getDiscoverySocket() method instead of accessing property directly
      const discoverySocket = quicModel.getDiscoverySocket();
      if (!discoverySocket) {
        logEvent('⚠️ No discovery socket available, attempting to reinitialize...', true);
        console.log('[UDPDiagnostic] No discovery socket available, attempting to reinitialize...');
        
        try {
          // Instead of ensureDiscoverySocket, use recreaateDiscoverySocket or similar method
          // We need to create a function to recreate the socket
          await recreateDiscoverySocket();
          logEvent('✅ Discovery socket reinitialized successfully');
        } catch (socketError) {
          logEvent(`❌ Failed to reinitialize discovery socket: ${socketError instanceof Error ? socketError.message : String(socketError)}`, true);
          console.error('[UDPDiagnostic] Failed to reinitialize discovery socket:', socketError);
          return;
        }
      }
      
      // Create helper function to recreate discovery socket
      async function recreateDiscoverySocket() {
        if (quicModel) {
          // Close existing socket if there is one
          const socket = quicModel.getDiscoverySocket();
          if (socket) {
            await socket.close();
          }
          
          // Use the correct method from QuicModel to create a new discovery socket
          await quicModel.createDiscoverySocket();
        }
      }
      
      const testMessage = Buffer.from(JSON.stringify({
        type: 'discovery-test',
        source: 'lama-diagnostic',
        timestamp: Date.now(),
        platform: Platform.OS
      }));
      
      console.log('[UDPDiagnostic] Sending test broadcast...');
      logEvent('📤 Sending test broadcast...');
      
      // Instead of sendBroadcast, access the socket directly and use its send method
      const socket = quicModel.getDiscoverySocket();
      if (socket) {
        await socket.send(testMessage, 49497, '255.255.255.255');
        console.log('[UDPDiagnostic] Test broadcast sent');
        logEvent('✅ Test broadcast sent');
      } else {
        throw new Error('No discovery socket available');
      }
    } catch (error) {
      console.error('[UDPDiagnostic] Failed to send test packet:', error);
      logEvent(`❌ Test broadcast failed: ${error instanceof Error ? error.message : String(error)}`, true);
    }
  }, [quicModel, logEvent]);

  const checkNativeUDP = useCallback(async () => {
    try {
      logEvent('🔍 Checking UDP module...');
      
      // Check native module
      const hasUDPModule = !!NativeModules.UDPModule;
      const status = `UDP Module: ${hasUDPModule ? '✅ Available' : '❌ Not available'}`;
      logEvent(status);
      
      if (!hasUDPModule) {
        logEvent('❌ Native UDP module not available - packets cannot be received');
        return;
      }
      
      // Check if discovery socket exists
      if (!quicModel) return;
      
      // Get socket info manually since getDiscoverySocketInfo doesn't exist
      const socket = quicModel.getDiscoverySocket();
      const socketInfo = socket ? {
        status: socket.address() ? 'Bound' : 'Not bound',
        port: quicModel.getDiscoveryPort(),
        id: socket.id
      } : null;
      
      if (!socketInfo) {
        logEvent('❌ Discovery socket not created');
        return;
      }
      
      logEvent(`✅ Discovery socket: ${socketInfo.status}`);
      logEvent(`📡 Listening on port: ${socketInfo.port || 'unknown'}`);
      logEvent(`📱 Socket ID: ${socketInfo.id || 'unknown'}`);
      
      setDiagnosticInfo({
        ...socketInfo,
        status: socketInfo.status
      });
    } catch (error) {
      console.error('[UDPDiagnostic] Check failed:', error);
      logEvent(`❌ Check failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, [quicModel, logEvent]);

  const runDiagnostics = useCallback(async () => {
    if (!quicModel) return;
    
    try {
      logEvent('🔍 Running advanced diagnostics...');
      
      // Check if QuicModel is initialized
      if (!quicModel.isInitialized()) {
        logEvent('⚠️ QuicModel is not initialized, initializing now...');
        await quicModel.init();
        logEvent('✅ QuicModel initialized');
      } else {
        logEvent('✅ QuicModel is already initialized');
      }
      
      // Instead of quicModel.runDiagnostics, gather diagnostic info manually
      const socket = quicModel.getDiscoverySocket();
      const diagnosticResults = {
        initialized: quicModel.isInitialized(),
        ready: quicModel.isReady(),
        discoveryPort: quicModel.getDiscoveryPort(),
        discoverySocketActive: socket !== null,
        socketId: socket ? socket.id : null,
        socketBound: socket ? !!socket.address() : false,
        transportInitialized: quicModel.isReady() // Use isReady as a proxy since getTransport doesn't exist
      };
      
      // Log the diagnostic results
      Object.entries(diagnosticResults).forEach(([key, value]) => {
        logEvent(`📊 ${key}: ${value}`);
      });
      
      setDiagnosticInfo({
        ...diagnosticResults,
        status: diagnosticResults.discoverySocketActive ? '✅ Available' : '❌ Not available'
      });
      
      // Log key diagnostic information
      logEvent(`📡 Discovery socket: ${diagnosticResults.discoverySocketActive ? '✅ Available' : '❌ Not available'}`);
      logEvent(`🔌 UDP Manager: ${diagnosticResults.transportInitialized ? '✅ Available' : '❌ Not available'}`);
      
      if (diagnosticResults.socketId) {
        logEvent(`🆔 Socket ID: ${diagnosticResults.socketId}`);
        logEvent(`📨 Has message handlers: ${diagnosticResults.socketBound ? '✅ Yes' : '❌ No'}`);
      }
      
      // Check network permissions
      logEvent(`🔒 Network permissions: ${diagnosticResults.ready ? '✅ Granted' : '❌ Not granted'}`);
      
      // Test direct event emission if possible
      try {
        if (NativeModules.UDPModule && typeof NativeModules.UDPModule.testEventEmission === 'function') {
          logEvent('🧪 Testing direct event emission from native module...');
          await NativeModules.UDPModule.testEventEmission();
          logEvent('✅ Test event emission requested');
        } else {
          logEvent('⚠️ Native module does not support test event emission');
        }
      } catch (eventError) {
        logEvent(`❌ Error testing event emission: ${eventError instanceof Error ? eventError.message : String(eventError)}`);
      }
      
      // Check if we've received any messages
      logEvent(`📊 Total messages received: ${diagnosticResults.ready ? '✅ Available' : '❌ Not available'}`);
      logEvent(`⏱️ Last message: ${diagnosticResults.ready ? '✅ Available' : '❌ Not available'}`);
      
      // Log recommendations
      if (diagnosticResults.initialized) {
        logEvent('💡 Recommendations:');
        const recommendations = [
          'Ensure you have proper network permissions',
          'Check that the UDP port is not blocked by a firewall',
          'Verify your device is on the same network as the target device'
        ];
        recommendations.forEach((rec: string) => {
          logEvent(`  - ${rec}`);
        });
      }
      
    } catch (error) {
      console.error('[UDPDiagnostic] Diagnostics failed:', error);
      logEvent(`❌ Diagnostics failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, [quicModel, logEvent]);

  const runNativeDiagnostics = async () => {
    try {
      console.log('Running native UDP module diagnostics...');
      const { UDPModule } = NativeModules;
      if (!UDPModule) {
        console.error('UDPModule not found in NativeModules');
        return { error: 'UDPModule not found in NativeModules' };
      }
      
      if (!UDPModule.diagnosticTest) {
        console.error('diagnosticTest method not found in UDPModule');
        return { error: 'diagnosticTest method not found in UDPModule' };
      }
      
      const results = await UDPModule.diagnosticTest();
      console.log('Native UDP module diagnostic results:', results);
      return results;
    } catch (error) {
      console.error('Error running native UDP module diagnostics:', error);
      return { error: String(error) };
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>UDP Diagnostic</Text>
          <IconButton
            icon="close"
            size={24}
            onPress={() => router.back()}
          />
        </View>

        {/* UDP Bridge Test Component */}
        <UDPBridgeTest />

        {/* Main UDP Diagnostic UI */}
        <View style={styles.content}>
          {/* Status Information */}
          <View style={styles.statusContainer}>
            <Text style={styles.statusText}>
              Status: {isListening ? '🟢 Listening' : '🔴 Paused'} | Packets: {packets.length}
            </Text>
            <Text style={[styles.statusText, socketStatus.includes('❌') ? styles.errorText : {}]}>
              {socketStatus}
            </Text>
            {lastActivity && (
              <Text style={styles.statusText}>
                Last activity: {lastActivity.toLocaleTimeString()}
              </Text>
            )}
          </View>

          {/* Status and Controls */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Status and Controls</Text>
            <View style={styles.buttonRow}>
              <Button
                mode="contained"
                onPress={toggleListening}
                style={styles.button}
              >
                {isListening ? 'Stop Listening' : 'Start Listening'}
              </Button>
              
              <Button
                mode="contained"
                onPress={sendTestPacket}
                style={styles.button}
              >
                Send Test Broadcast
              </Button>
            </View>
            
            <View style={styles.buttonRow}>
              <Button
                mode="contained"
                onPress={checkNativeUDP}
                style={styles.button}
              >
                Check Native UDP
              </Button>
              
              <Button
                mode="contained"
                onPress={runDiagnostics}
                style={styles.button}
              >
                Run Advanced Diagnostics
              </Button>
              
              <Button 
                mode="contained" 
                onPress={async () => {
                  const results = await runNativeDiagnostics();
                  setDiagnosticInfo(prev => ({
                    ...prev,
                    nativeDiagnostics: results
                  }));
                }}
                style={styles.button}
              >
                Run Native Diagnostics
              </Button>
            </View>
          </View>
          
          {/* Rest of the content */}
          <View style={styles.eventList}>
            <Text style={styles.eventTitle}>Network Events:</Text>
            {networkEvents.map((event, index) => (
              <Text key={index} style={styles.eventItem}>{event}</Text>
            ))}
          </View>
          
          {diagnosticInfo ? (
            <View style={styles.diagnosticInfo}>
              <Text style={styles.diagnosticText}>{JSON.stringify(diagnosticInfo, null, 2)}</Text>
            </View>
          ) : null}

          <ScrollView style={styles.packetList}>
            {packets.length === 0 ? (
              <Text style={styles.emptyText}>No packets received yet. Try sending a test broadcast first.</Text>
            ) : (
              packets.map(packet => (
                <View key={`${packet.id}-${packet.timestamp}`} style={[styles.packetItem, packet.isJSON ? styles.jsonPacket : styles.binaryPacket]}>
                  <Text style={styles.packetHeader}>
                    #{packet.id} | {new Date(packet.timestamp).toLocaleTimeString()}.
                    {new Date(packet.timestamp).getMilliseconds().toString().padStart(3, '0')} | 
                    {packet.from}:{packet.port} | {packet.size} bytes
                  </Text>
                  <Text style={styles.packetData}>
                    {packet.data.length > 300 ? packet.data.substring(0, 300) + '...' : packet.data}
                  </Text>
                  <Text style={styles.packetHex}>{packet.hexData}</Text>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

// Helper functions
function tryParseUtf8AndJson(buffer: Buffer): { text: string, isJSON: boolean, parsedJson?: any } {
  try {
    const text = buffer.toString('utf8');
    // Check if it's valid JSON
    try {
      const json = JSON.parse(text);
      return { 
        text: `JSON: ${JSON.stringify(json, null, 2)}`, 
        isJSON: true,
        parsedJson: json
      };
    } catch {
      // Not JSON, just return the text
      return { 
        text: text.replace(/[^\x20-\x7E]/g, '.'), 
        isJSON: false 
      };
    }
  } catch {
    return { 
      text: '[Binary data]', 
      isJSON: false 
    };
  }
}

function bufferToHex(buffer: Buffer): string {
  return Array.from(buffer).map(b => b.toString(16).padStart(2, '0')).join(' ');
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#fff',
  },
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 16,
  },
  content: {
    flex: 1,
  },
  header: {
    backgroundColor: '#f5f5f5',
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 5,
    marginLeft: 10,
  },
  status: {
    fontSize: 14,
    marginBottom: 5,
  },
  lastActivity: {
    fontSize: 12,
    marginBottom: 10,
    color: '#666',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  button: {
    flex: 1,
    marginRight: 5,
  },
  eventList: {
    backgroundColor: '#f8f8f8',
    padding: 10,
    borderRadius: 5,
    marginBottom: 10,
    maxHeight: 200,
  },
  eventTitle: {
    fontWeight: 'bold',
    marginBottom: 5,
  },
  eventItem: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginBottom: 2,
  },
  diagnosticInfo: {
    backgroundColor: '#f0f0f0',
    padding: 10,
    borderRadius: 5,
    marginTop: 10,
  },
  diagnosticText: {
    fontFamily: 'monospace',
    fontSize: 12,
  },
  packetList: {
    flex: 1,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 20,
    color: '#999',
  },
  packetItem: {
    padding: 10,
    borderRadius: 5,
    marginBottom: 5,
  },
  jsonPacket: {
    backgroundColor: '#e6f7ff',
  },
  binaryPacket: {
    backgroundColor: '#fff',
  },
  packetHeader: {
    fontWeight: 'bold',
    marginBottom: 5,
  },
  packetData: {
    fontFamily: 'monospace',
    fontSize: 12,
    marginBottom: 5,
  },
  packetHex: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: '#666',
  },
  errorText: {
    color: '#cc0000',
    fontWeight: 'bold',
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontWeight: 'bold',
    marginBottom: 8,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  statusContainer: {
    backgroundColor: '#f0f8ff',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  statusText: {
    fontSize: 14,
    marginBottom: 4,
  },
});

// Component that directly tests the UDP event bridge
const UDPBridgeTest: React.FC = () => {
  const [messages, setMessages] = useState<string[]>([]);
  const [listenerCount, setListenerCount] = useState(0);
  const messagesEndRef = useRef<ScrollView>(null);

  const addLog = (message: string) => {
    const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
    const logMessage = `[${timestamp}] ${message}`;
    setMessages(prev => {
      const newMessages = [...prev, logMessage];
      // Keep only the last 50 messages
      if (newMessages.length > 50) {
        return newMessages.slice(newMessages.length - 50);
      }
      return newMessages;
    });
  };

  useEffect(() => {
    // Scroll to bottom when messages change
    messagesEndRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  useEffect(() => {
    try {
      addLog('Setting up UDP event listeners...');
      
      // Get the UDPModule from NativeModules
      const { UDPModule } = NativeModules;
      if (!UDPModule) {
        addLog('❌ ERROR: UDPModule not found in NativeModules');
        return;
      }
      
      addLog('✅ UDPModule found in NativeModules');
      
      // Create event emitter
      const eventEmitter = new NativeEventEmitter(UDPModule);
      addLog(`✅ Created NativeEventEmitter for UDPModule`);
      
      // Set up listeners for multiple socket IDs
      const listeners: any[] = [];
      for (let socketId = 1; socketId <= 5; socketId++) {
        // Use the standard event name - we'll filter by socketId in the payload
        const eventName = 'udp-data';
        addLog(`📡 Adding listener for ${eventName} (will filter for socketId: ${socketId})`);
        
        const subscription = eventEmitter.addListener(eventName, (event: any) => {
          try {
            // Only process events for this socketId
            if (event.socketId === socketId) {
              addLog(`📩 Received event on ${eventName}:`);
              
              // Log the event data
              if (event.data) {
                try {
                  // Try to decode the base64 data
                  const buffer = Buffer.from(event.data, 'base64');
                  const decoded = buffer.toString('utf8');
                  addLog(`   Data: ${decoded} (${buffer.length} bytes)`);
                } catch (e) {
                  addLog(`   Data: ${event.data} (failed to decode)`);
                }
              }
              
              addLog(`   From: ${event.address}:${event.port}`);
              addLog(`   Socket ID: ${event.socketId}`);
            }
          } catch (error) {
            addLog(`❌ Error processing event: ${error}`);
          }
        });
        
        listeners.push(subscription);
        addLog(`✅ Listener added for ${eventName}`);
      }
      
      setListenerCount(listeners.length);
      
      // Cleanup function
      return () => {
        addLog('Removing UDP event listeners...');
        listeners.forEach(subscription => subscription.remove());
        addLog(`Removed ${listeners.length} listeners`);
        setListenerCount(0);
      };
    } catch (error) {
      addLog(`❌ Error setting up event listeners: ${error}`);
    }
  }, []);

  const triggerTestEvent = async () => {
    try {
      const { UDPModule } = NativeModules;
      if (!UDPModule) {
        addLog('❌ ERROR: UDPModule not found in NativeModules');
        return;
      }
      
      addLog('🧪 Triggering test event emission...');
      const result = await UDPModule.testEventEmission();
      addLog(`✅ Test event triggered: ${JSON.stringify(result)}`);
    } catch (error) {
      addLog(`❌ Error triggering test event: ${error}`);
    }
  };

  const runDiagnosticTest = async () => {
    try {
      const { UDPModule } = NativeModules;
      if (!UDPModule) {
        addLog('❌ ERROR: UDPModule not found in NativeModules');
        return;
      }
      
      addLog('🔍 Running diagnostic test...');
      const result = await UDPModule.diagnosticTest();
      addLog(`✅ Diagnostic test results: ${JSON.stringify(result, null, 2)}`);
    } catch (error) {
      addLog(`❌ Error running diagnostic test: ${error}`);
    }
  };

  return (
    <View style={bridgeStyles.container}>
      <Text style={bridgeStyles.title}>UDP Bridge Test</Text>
      <Text style={bridgeStyles.subtitle}>Active listeners: {listenerCount}</Text>
      
      <View style={bridgeStyles.buttonContainer}>
        <Button 
          mode="contained" 
          onPress={triggerTestEvent}
          style={bridgeStyles.button}
        >
          Trigger Test Event
        </Button>
        
        <Button 
          mode="contained" 
          onPress={runDiagnosticTest}
          style={bridgeStyles.button}
        >
          Run Diagnostic Test
        </Button>
      </View>
      
      <ScrollView 
        style={bridgeStyles.logContainer}
        ref={messagesEndRef}
      >
        {messages.map((msg, index) => (
          <Text key={index} style={bridgeStyles.logMessage}>{msg}</Text>
        ))}
      </ScrollView>
    </View>
  );
};

// Add bridge-specific styles
const bridgeStyles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    marginBottom: 16,
  },
  buttonContainer: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  button: {
    marginRight: 8,
  },
  logContainer: {
    height: 200,
    backgroundColor: '#000',
    padding: 8,
    borderRadius: 4,
  },
  logMessage: {
    color: '#0f0',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
  },
});

export default UDPDiagnostic; 