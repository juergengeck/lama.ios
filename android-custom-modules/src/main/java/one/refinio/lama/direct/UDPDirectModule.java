package one.refinio.lama.direct;

import android.util.Log;
import android.util.SparseArray;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.module.annotations.ReactModule;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.facebook.jni.HybridData;
import com.facebook.proguard.annotations.DoNotStrip;
import com.facebook.react.turbomodule.core.CallInvokerHolderImpl;

import java.nio.ByteBuffer;
import java.util.HashMap;
import java.util.Map;

/**
 * UDPDirectModule - Provides direct memory buffer support for UDP communication
 * 
 * This module uses JSI (JavaScript Interface) to provide zero-copy buffer handling
 * between native code and JavaScript. It works in conjunction with the UDPModule
 * to provide efficient UDP communication.
 */
@ReactModule(name = UDPDirectModule.NAME)
public class UDPDirectModule extends ReactContextBaseJavaModule {
    private static final String TAG = "UDPDirectModule";
    public static final String NAME = "UDPDirectModule";
    private static final int MAX_BUFFER_SIZE = 1024 * 1024; // 1MB
    private static final int DEFAULT_POOL_SIZE = 10;
    
    // Native methods implemented in C++
    @DoNotStrip
    private native HybridData initHybrid(long jsContextNativePointer);
    
    @DoNotStrip
    private native ByteBuffer nativeCreateBuffer(int size);
    
    @DoNotStrip
    private native void nativeReleaseBuffer(ByteBuffer buffer);
    
    @DoNotStrip
    private native void nativeSendDirect(int socketId, ByteBuffer buffer, String address, int port);
    
    @DoNotStrip
    private native void nativeRegisterDirectSocket(int socketId);
    
    @DoNotStrip
    private native void nativeUnregisterDirectSocket(int socketId);
    
    // Load the C++ library
    static {
        System.loadLibrary("udpdirectmodule_jni");
    }
    
    private final ReactApplicationContext reactContext;
    private HybridData mHybridData;
    private final Map<Integer, ByteBuffer> bufferPool = new HashMap<>();
    
    // Buffer management
    private final SparseArray<ByteBuffer> buffers = new SparseArray<>();
    private int nextBufferId = 1;

    // Socket management
    private final SparseArray<Integer> registeredSockets = new SparseArray<>();
    
    public UDPDirectModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
        Log.i(TAG, "UDPDirectModule initialized");
    }
    
    @Override
    @NonNull
    public String getName() {
        return NAME;
    }
    
    @Override
    public Map<String, Object> getConstants() {
        final Map<String, Object> constants = new HashMap<>();
        constants.put("MAX_BUFFER_SIZE", MAX_BUFFER_SIZE);
        constants.put("DEFAULT_POOL_SIZE", DEFAULT_POOL_SIZE);
        return constants;
    }
    
    /**
     * Initialize the module with the JavaScript runtime
     */
    @ReactMethod(isBlockingSynchronousMethod = true)
    public boolean initialize() {
        try {
            // Get the JavaScript runtime pointer
            CallInvokerHolderImpl jsCallInvokerHolder = 
                (CallInvokerHolderImpl) reactContext.getCatalystInstance().getJSCallInvokerHolder();
            
            // Initialize the C++ side
            mHybridData = initHybrid(jsCallInvokerHolder.getJavaScriptCallInvokerHolder());
            return true;
        } catch (Exception e) {
            e.printStackTrace();
            return false;
        }
    }
    
    /**
     * Create a direct buffer of the specified size
     *
     * @param size Buffer size in bytes
     * @param promise Promise to resolve with the buffer ID
     */
    @ReactMethod
    public void createDirectBuffer(int size, Promise promise) {
        if (size <= 0 || size > MAX_BUFFER_SIZE) {
            promise.reject("INVALID_SIZE", "Buffer size must be between 1 and " + MAX_BUFFER_SIZE);
            return;
        }

        try {
            // Allocate a direct ByteBuffer
            ByteBuffer buffer = ByteBuffer.allocateDirect(size);
            
            // Generate a unique buffer ID
            int bufferId = nextBufferId++;
            
            // Store the buffer
            buffers.put(bufferId, buffer);
            
            Log.i(TAG, "Created direct buffer #" + bufferId + " with size " + size);
            promise.resolve(bufferId);
        } catch (Exception e) {
            Log.e(TAG, "Error creating direct buffer", e);
            promise.reject("CREATE_BUFFER_ERROR", e.getMessage(), e);
        }
    }
    
    /**
     * Release a direct buffer
     *
     * @param bufferId Buffer ID to release
     * @param promise Promise to resolve with success status
     */
    @ReactMethod
    public void releaseDirectBuffer(int bufferId, Promise promise) {
        ByteBuffer buffer = buffers.get(bufferId);
        if (buffer != null) {
            buffers.remove(bufferId);
            Log.i(TAG, "Released direct buffer #" + bufferId);
            promise.resolve(true);
        } else {
            Log.w(TAG, "Attempted to release non-existent buffer #" + bufferId);
            promise.resolve(false);
        }
    }
    
    /**
     * Send data using a direct buffer
     *
     * @param socketId Socket ID to send on
     * @param bufferId Buffer ID containing the data
     * @param length Length of data to send
     * @param host Destination host
     * @param port Destination port
     * @param promise Promise to resolve with bytes sent
     */
    @ReactMethod
    public void sendDirect(int socketId, int bufferId, int length, String host, int port, Promise promise) {
        // This is a stub implementation - in a real implementation,
        // we would use the native UDP socket API to send the data
        Log.i(TAG, String.format("[Stub] Sending direct buffer #%d to %s:%d (socket: %d, length: %d)",
                bufferId, host, port, socketId, length));
        
        // For now just resolve with success (0 bytes sent)
        promise.resolve(0);
    }
    
    /**
     * Register a socket for direct message delivery
     *
     * @param socketId Socket ID to register
     * @param promise Promise to resolve with success status
     */
    @ReactMethod
    public void registerDirectMessages(int socketId, Promise promise) {
        // This is a stub implementation - in a real implementation,
        // we would register the socket to receive direct messages
        registeredSockets.put(socketId, socketId);
        Log.i(TAG, "Registered socket " + socketId + " for direct messages");
        promise.resolve(true);
    }
    
    /**
     * Unregister a socket from direct message delivery
     *
     * @param socketId Socket ID to unregister
     * @param promise Promise to resolve with success status
     */
    @ReactMethod
    public void unregisterDirectMessages(int socketId, Promise promise) {
        // This is a stub implementation - in a real implementation,
        // we would unregister the socket from receiving direct messages
        registeredSockets.remove(socketId);
        Log.i(TAG, "Unregistered socket " + socketId + " from direct messages");
        promise.resolve(true);
    }
    
    /**
     * Send a direct message event to JavaScript
     *
     * @param socketId Socket ID that received the message
     * @param bufferId Buffer ID containing the message data
     * @param address Remote address of the sender
     * @param port Remote port of the sender
     * @param size Size of the received data
     */
    private void sendDirectMessageEvent(int socketId, int bufferId, String address, int port, int size) {
        WritableMap params = Arguments.createMap();
        params.putInt("socketId", socketId);
        params.putInt("buffer", bufferId);
        params.putString("address", address);
        params.putInt("port", port);
        params.putInt("size", size);
    public void emitDirectMessage(int socketId, ByteBuffer buffer, String address, int port, int size) {
        if (reactContext.hasActiveReactInstance()) {
            // Create the event data
            WritableMap params = Arguments.createMap();
            params.putInt("socketId", socketId);
            params.putInt("bufferId", System.identityHashCode(buffer));
            
            WritableMap remoteInfo = Arguments.createMap();
            remoteInfo.putString("address", address);
            remoteInfo.putInt("port", port);
            remoteInfo.putString("family", "IPv4");
            remoteInfo.putInt("size", size);
            
            params.putMap("remoteInfo", remoteInfo);
            
            // Emit the event
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                .emit("directMessage", params);
        }
    }
    
    @Override
    public void onCatalystInstanceDestroy() {
        // Clean up all buffers
        for (ByteBuffer buffer : bufferPool.values()) {
            nativeReleaseBuffer(buffer);
        }
        bufferPool.clear();
        
        // Clean up the hybrid data
        if (mHybridData != null) {
            mHybridData.resetNative();
            mHybridData = null;
        }
        
        super.onCatalystInstanceDestroy();
    }
} 