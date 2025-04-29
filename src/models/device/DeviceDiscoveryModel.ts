/**
 * Process a discovered ESP32 device
 * 
 * @param message The message containing ESP32 device information
 * @param sender The sender information
 */
private processEsp32Device(message: any, sender: SenderInfo): Device | undefined {
  try {
    // Check for required fields in ESP32 format
    if (!message.deviceId) {
      console.warn('[DeviceDiscoveryModel] Invalid ESP32 device message, missing deviceId');
      return undefined;
    }
    
    // Get device ID
    const deviceId = message.deviceId;
    
    // Check if we already have this device
    const existingDevice = this._discoveredDevices.get(deviceId);
    
    // Track the device port - ESP32s typically listen on the same port they send from (49497)
    // or on the standard QUIC port 443, but we'll use the sender port to be safe
    const devicePort = sender.port;
    
    // If no device type is specified, this is probably an ESP32 based on the message format
    if (!message.type) {
      console.log('[DeviceDiscoveryModel] Recognized ESP32 device without type field:', deviceId);
    }
    
    // Create or update device
    const device: Device = {
      deviceId,
      address: sender.address,
      port: devicePort,
      lastSeen: Date.now(),
      protocol: 'udp',
      deviceType: message.type || 'ESP32',
      name: message.name || `ESP32-${deviceId.substring(deviceId.length - 10)}`,
      capabilities: message.capabilities || ['wifi'],
      version: message.version || '1.0.0',
      hasValidCredential: !!message.credentialId && !!message.credentialIsValid,
      credentialId: message.credentialId,
      owner: message.credentialOwner || ''
    };
    
    // If this is a new device or update is needed
    if (!existingDevice || 
        existingDevice.address !== device.address ||
        existingDevice.port !== device.port ||
        existingDevice.hasValidCredential !== device.hasValidCredential) {
      
      // Update tracked device
      this._discoveredDevices.set(deviceId, device);
      
      // Notify listeners about the device
      this.onDeviceDiscovered.emit(device);
      
      console.log('[DeviceDiscoveryModel] Processed device:', device.name, `(${device.deviceId})`, 'at', `${device.address}:${device.port}`);
    }
    
    return device;
  } catch (error) {
    console.error('[DeviceDiscoveryModel] Error processing ESP32 device:', error);
    return undefined;
  }
} 