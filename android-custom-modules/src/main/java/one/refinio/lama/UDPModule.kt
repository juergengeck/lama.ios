package one.refinio.lama

import android.util.Base64
import android.util.Log
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.MulticastSocket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/**
 * UDPModule for Android
 * 
 * This module provides UDP socket functionality for React Native on Android
 * using Java's DatagramSocket API.
 */
class UDPModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
    private val TAG = "UDPModule"
    
    // Socket storage
    private val sockets = ConcurrentHashMap<Int, SocketInfo>()
    private var nextSocketId = 1
    
    // Thread pool for socket operations
    private val executor: ExecutorService = Executors.newCachedThreadPool()
    
    // Socket information class
    private data class SocketInfo(
        val socket: DatagramSocket,
        val type: String,
        val debug: Boolean,
        var receiveThread: Thread? = null,
        var isClosed: Boolean = false
    )
    
    override fun getName(): String {
        return "UDPModule"
    }
    
    /**
     * Create a new UDP socket
     */
    @ReactMethod
    fun create(options: ReadableMap, promise: Promise) {
        try {
            val type = if (options.hasKey("type")) options.getString("type") else "udp4"
            val debug = if (options.hasKey("debug")) options.getBoolean("debug") else false
            
            val socket = DatagramSocket(null) // Don't bind yet
            
            val socketId = nextSocketId++
            sockets[socketId] = SocketInfo(socket, type, debug)
            
            if (debug) {
                Log.d(TAG, "Created socket with ID: $socketId")
            }
            
            promise.resolve(socketId)
        } catch (e: Exception) {
            promise.reject("UDP_CREATE_ERROR", "Failed to create socket: ${e.message}", e)
        }
    }
    
    /**
     * Bind the socket to a port and address
     */
    @ReactMethod
    fun bind(socketId: Int, port: Int, address: String, promise: Promise) {
        val socketInfo = sockets[socketId]
        if (socketInfo == null) {
            promise.reject("UDP_BIND_ERROR", "Socket not found: $socketId")
            return
        }
        
        executor.execute {
            try {
                val socket = socketInfo.socket
                val inetAddress = if (address.isEmpty() || address == "0.0.0.0") {
                    null // Bind to all interfaces
                } else {
                    InetAddress.getByName(address)
                }
                
                socket.reuseAddress = true
                socket.bind(java.net.InetSocketAddress(inetAddress, port))
                
                if (socketInfo.debug) {
                    Log.d(TAG, "Socket $socketId bound to ${address}:$port")
                }
                
                // Start the receive thread
                startReceiveThread(socketId, socketInfo)
                
                // Emit the listening event
                sendEvent("listening-$socketId", Arguments.createMap())
                
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("UDP_BIND_ERROR", "Failed to bind socket: ${e.message}", e)
            }
        }
    }
    
    /**
     * Send data to a specific destination
     */
    @ReactMethod
    fun send(socketId: Int, data: String, port: Int, address: String, promise: Promise) {
        val socketInfo = sockets[socketId]
        if (socketInfo == null) {
            promise.reject("UDP_SEND_ERROR", "Socket not found: $socketId")
            return
        }
        
        executor.execute {
            try {
                val socket = socketInfo.socket
                
                // Decode the base64 data
                val bytes = Base64.decode(data, Base64.DEFAULT)
                
                // Create the packet
                val packet = DatagramPacket(
                    bytes,
                    bytes.size,
                    InetAddress.getByName(address),
                    port
                )
                
                // Send the packet
                socket.send(packet)
                
                if (socketInfo.debug) {
                    Log.d(TAG, "Socket $socketId sent ${bytes.size} bytes to ${address}:$port")
                }
                
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("UDP_SEND_ERROR", "Failed to send data: ${e.message}", e)
            }
        }
    }
    
    /**
     * Close the socket
     */
    @ReactMethod
    fun close(socketId: Int, promise: Promise) {
        val socketInfo = sockets[socketId]
        if (socketInfo == null) {
            promise.reject("UDP_CLOSE_ERROR", "Socket not found: $socketId")
            return
        }
        
        executor.execute {
            try {
                socketInfo.isClosed = true
                socketInfo.receiveThread?.interrupt()
                socketInfo.socket.close()
                sockets.remove(socketId)
                
                if (socketInfo.debug) {
                    Log.d(TAG, "Socket $socketId closed")
                }
                
                // Emit the close event
                sendEvent("close-$socketId", Arguments.createMap())
                
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("UDP_CLOSE_ERROR", "Failed to close socket: ${e.message}", e)
            }
        }
    }
    
    /**
     * Add membership to a multicast group
     */
    @ReactMethod
    fun addMembership(socketId: Int, multicastAddress: String, interfaceAddress: String, promise: Promise) {
        val socketInfo = sockets[socketId]
        if (socketInfo == null) {
            promise.reject("UDP_MEMBERSHIP_ERROR", "Socket not found: $socketId")
            return
        }
        
        executor.execute {
            try {
                val socket = socketInfo.socket
                
                // Check if the socket is a MulticastSocket
                if (socket !is MulticastSocket) {
                    // Create a new MulticastSocket with the same port
                    val multicastSocket = MulticastSocket(socket.localPort)
                    multicastSocket.reuseAddress = true
                    
                    // Close the old socket
                    socket.close()
                    
                    // Replace the socket in the map
                    socketInfo.receiveThread?.interrupt()
                    sockets[socketId] = socketInfo.copy(socket = multicastSocket)
                    
                    // Start a new receive thread
                    startReceiveThread(socketId, sockets[socketId]!!)
                }
                
                // Join the multicast group
                val group = InetAddress.getByName(multicastAddress)
                (socket as MulticastSocket).joinGroup(group)
                
                if (socketInfo.debug) {
                    Log.d(TAG, "Socket $socketId joined multicast group: $multicastAddress")
                }
                
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("UDP_MEMBERSHIP_ERROR", "Failed to add membership: ${e.message}", e)
            }
        }
    }
    
    /**
     * Drop membership from a multicast group
     */
    @ReactMethod
    fun dropMembership(socketId: Int, multicastAddress: String, interfaceAddress: String, promise: Promise) {
        val socketInfo = sockets[socketId]
        if (socketInfo == null) {
            promise.reject("UDP_MEMBERSHIP_ERROR", "Socket not found: $socketId")
            return
        }
        
        executor.execute {
            try {
                val socket = socketInfo.socket
                
                // Check if the socket is a MulticastSocket
                if (socket is MulticastSocket) {
                    // Leave the multicast group
                    val group = InetAddress.getByName(multicastAddress)
                    socket.leaveGroup(group)
                    
                    if (socketInfo.debug) {
                        Log.d(TAG, "Socket $socketId left multicast group: $multicastAddress")
                    }
                }
                
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("UDP_MEMBERSHIP_ERROR", "Failed to drop membership: ${e.message}", e)
            }
        }
    }
    
    /**
     * Set broadcast mode
     */
    @ReactMethod
    fun setBroadcast(socketId: Int, flag: Boolean, promise: Promise) {
        val socketInfo = sockets[socketId]
        if (socketInfo == null) {
            promise.reject("UDP_BROADCAST_ERROR", "Socket not found: $socketId")
            return
        }
        
        executor.execute {
            try {
                val socket = socketInfo.socket
                socket.broadcast = flag
                
                if (socketInfo.debug) {
                    Log.d(TAG, "Socket $socketId broadcast mode set to: $flag")
                }
                
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("UDP_BROADCAST_ERROR", "Failed to set broadcast mode: ${e.message}", e)
            }
        }
    }
    
    /**
     * Start a thread to receive data
     */
    private fun startReceiveThread(socketId: Int, socketInfo: SocketInfo) {
        val socket = socketInfo.socket
        val debug = socketInfo.debug
        
        // Create a new thread for receiving data
        val receiveThread = thread {
            val buffer = ByteArray(65536) // 64K buffer
            
            try {
                while (!socketInfo.isClosed && !Thread.currentThread().isInterrupted) {
                    val packet = DatagramPacket(buffer, buffer.size)
                    
                    try {
                        // Receive data (blocking call)
                        socket.receive(packet)
                        
                        // Get the data
                        val data = packet.data.copyOfRange(0, packet.length)
                        val address = packet.address.hostAddress
                        val port = packet.port
                        
                        if (debug) {
                            Log.d(TAG, "Socket $socketId received ${data.size} bytes from ${address}:$port")
                        }
                        
                        // Create the event data
                        val eventData = Arguments.createMap()
                        eventData.putString("data", Base64.encodeToString(data, Base64.NO_WRAP))
                        eventData.putString("address", address)
                        eventData.putInt("port", port)
                        
                        // Emit the message event
                        sendEvent("message-$socketId", eventData)
                    } catch (e: Exception) {
                        if (!socketInfo.isClosed && !Thread.currentThread().isInterrupted) {
                            // Only report errors if the socket is still open
                            Log.e(TAG, "Error receiving data: ${e.message}", e)
                            
                            // Create the error event
                            val eventData = Arguments.createMap()
                            eventData.putString("error", e.message ?: "Unknown error")
                            
                            // Emit the error event
                            sendEvent("error-$socketId", eventData)
                        }
                    }
                }
            } catch (e: Exception) {
                if (!socketInfo.isClosed) {
                    Log.e(TAG, "Receive thread error: ${e.message}", e)
                    
                    // Create the error event
                    val eventData = Arguments.createMap()
                    eventData.putString("error", e.message ?: "Unknown error")
                    
                    // Emit the error event
                    sendEvent("error-$socketId", eventData)
                }
            }
            
            if (debug) {
                Log.d(TAG, "Receive thread for socket $socketId stopped")
            }
        }
        
        // Store the thread in the socket info
        socketInfo.receiveThread = receiveThread
    }
    
    /**
     * Send an event to JavaScript
     */
    private fun sendEvent(eventName: String, params: WritableMap) {
        reactApplicationContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }
    
    /**
     * Clean up when the module is destroyed
     */
    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        
        // Close all sockets
        for ((socketId, socketInfo) in sockets) {
            try {
                socketInfo.isClosed = true
                socketInfo.receiveThread?.interrupt()
                socketInfo.socket.close()
            } catch (e: Exception) {
                Log.e(TAG, "Error closing socket $socketId: ${e.message}", e)
            }
        }
        
        // Clear the socket map
        sockets.clear()
        
        // Shutdown the executor
        executor.shutdown()
    }
} 