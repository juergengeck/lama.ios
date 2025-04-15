/**
 * RNLlamaModule.java - React Native Llama Module for Android
 * 
 * This class defines the core React Native module implementation for
 * LLaMA inference on Android platforms. It provides a bridge between
 * JavaScript/TypeScript and the native C++ implementation via JNI.
 * 
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 */

package com.rnllama;

import android.util.Log;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.module.annotations.ReactModule;

import com.facebook.react.turbomodule.core.interfaces.NativeRNLlamaSpec;

/**
 * Core implementation of the RNLlama React Native module
 * 
 * This module provides methods to:
 * - Initialize LLaMA contexts with configurable parameters
 * - Retrieve model information
 * - Control native logging
 * - Set context limits
 * - Release resources
 */
@ReactModule(name = RNLlamaModule.NAME)
public class RNLlamaModule extends ReactContextBaseJavaModule implements NativeRNLlamaSpec {
    public static final String NAME = "RNLlama";
    private static final String TAG = "RNLlamaModule";

    private final ReactApplicationContext reactContext;
    private final RNLlama llama;

    /**
     * Constructor for the RNLlamaModule
     * 
     * @param reactContext The React application context
     */
    public RNLlamaModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
        this.llama = new RNLlama(reactContext);
        Log.d(TAG, "RNLlamaModule initialized");
    }

    /**
     * Get the name of this module
     * 
     * @return The module name as used in JavaScript
     */
    @Override
    @NonNull
    public String getName() {
        return NAME;
    }

    /**
     * Toggle native logging
     * 
     * @param enabled Whether to enable logging
     * @param promise Promise to resolve when complete
     */
    @ReactMethod
    public void toggleNativeLog(boolean enabled, Promise promise) {
        Log.d(TAG, "toggleNativeLog: " + enabled);
        try {
            llama.toggleNativeLog(enabled, promise);
        } catch (Exception e) {
            Log.e(TAG, "Error in toggleNativeLog", e);
            promise.reject("llama_error", "Error toggling native log: " + e.getMessage(), e);
        }
    }

    /**
     * Set the maximum number of contexts
     * 
     * @param limit Maximum number of contexts
     * @param promise Promise to resolve when complete
     */
    @ReactMethod
    public void setContextLimit(double limit, Promise promise) {
        Log.d(TAG, "setContextLimit: " + limit);
        try {
            llama.setContextLimit(limit, promise);
        } catch (Exception e) {
            Log.e(TAG, "Error in setContextLimit", e);
            promise.reject("llama_error", "Error setting context limit: " + e.getMessage(), e);
        }
    }

    /**
     * Get model information
     * 
     * @param path Path to the model file
     * @param skip Array of information to skip
     * @param promise Promise to resolve with model information
     */
    @ReactMethod
    public void modelInfo(String path, ReadableArray skip, Promise promise) {
        Log.d(TAG, "modelInfo: " + path);
        try {
            llama.modelInfo(path, skip, promise);
        } catch (Exception e) {
            Log.e(TAG, "Error in modelInfo", e);
            promise.reject("llama_error", "Error getting model info: " + e.getMessage(), e);
        }
    }

    /**
     * Initialize a LLaMA context
     * 
     * @param contextId Unique identifier for the context
     * @param params Configuration parameters for initialization
     * @param promise Promise to resolve with context information
     */
    @ReactMethod
    public void initContext(double contextId, ReadableMap params, Promise promise) {
        Log.d(TAG, "initContext: " + contextId);
        try {
            llama.initContext(contextId, params, promise);
        } catch (Exception e) {
            Log.e(TAG, "Error in initContext", e);
            promise.reject("llama_error", "Error initializing context: " + e.getMessage(), e);
        }
    }

    @ReactMethod
    public void getFormattedChat(double contextId, String messages, String chatTemplate, ReadableMap params, Promise promise) {
        llama.getFormattedChat(contextId, messages, chatTemplate, params, promise);
    }

    @ReactMethod
    public void loadSession(double contextId, String filepath, Promise promise) {
        llama.loadSession(contextId, filepath, promise);
    }

    @ReactMethod
    public void saveSession(double contextId, String filepath, double size, Promise promise) {
        llama.saveSession(contextId, filepath, size, promise);
    }

    @ReactMethod
    public void completion(double contextId, ReadableMap params, Promise promise) {
        llama.completion(contextId, params, promise);
    }

    @ReactMethod
    public void stopCompletion(double contextId, Promise promise) {
        llama.stopCompletion(contextId, promise);
    }

    @ReactMethod
    public void tokenize(double contextId, String text, Promise promise) {
        llama.tokenize(contextId, text, promise);
    }

    @ReactMethod
    public void detokenize(double contextId, ReadableArray tokens, Promise promise) {
        llama.detokenize(contextId, tokens, promise);
    }

    @ReactMethod
    public void embedding(double contextId, String text, ReadableMap params, Promise promise) {
        llama.embedding(contextId, text, params, promise);
    }

    @ReactMethod
    public void bench(double contextId, double pp, double tg, double pl, double nr, Promise promise) {
        llama.bench(contextId, pp, tg, pl, nr, promise);
    }

    @ReactMethod
    public void applyLoraAdapters(double contextId, ReadableArray loraAdapters, Promise promise) {
        llama.applyLoraAdapters(contextId, loraAdapters, promise);
    }

    @ReactMethod
    public void removeLoraAdapters(double contextId, Promise promise) {
        llama.removeLoraAdapters(contextId, promise);
    }

    @ReactMethod
    public void getLoadedLoraAdapters(double contextId, Promise promise) {
        llama.getLoadedLoraAdapters(contextId, promise);
    }

    /**
     * Release all LLaMA contexts and free resources
     * 
     * @param promise Promise to resolve when complete
     */
    @ReactMethod
    public void releaseAllContexts(Promise promise) {
        Log.d(TAG, "releaseAllContexts");
        try {
            llama.releaseAllContexts(promise);
        } catch (Exception e) {
            Log.e(TAG, "Error in releaseAllContexts", e);
            promise.reject("llama_error", "Error releasing contexts: " + e.getMessage(), e);
        }
    }
} 