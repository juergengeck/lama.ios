/**
 * TurboModule spec for RNLlama.
 * This file defines the interface for the RNLlama module using the new TurboModule system.
 */
package com.facebook.react.turbomodule.core.interfaces;

import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.turbomodule.core.interfaces.TurboModule;

public interface NativeRNLlamaSpec extends TurboModule {
    void toggleNativeLog(boolean enabled, Promise promise);
    void setContextLimit(double limit, Promise promise);
    void modelInfo(String path, ReadableArray skip, Promise promise);
    void initContext(double contextId, ReadableMap params, Promise promise);
    void getFormattedChat(double contextId, String messages, String chatTemplate, ReadableMap params, Promise promise);
    void loadSession(double contextId, String filepath, Promise promise);
    void saveSession(double contextId, String filepath, double size, Promise promise);
    void completion(double contextId, ReadableMap params, Promise promise);
    void stopCompletion(double contextId, Promise promise);
    void tokenize(double contextId, String text, Promise promise);
    void detokenize(double contextId, ReadableArray tokens, Promise promise);
    void embedding(double contextId, String text, ReadableMap params, Promise promise);
    void bench(double contextId, double pp, double tg, double pl, double nr, Promise promise);
    void applyLoraAdapters(double contextId, ReadableArray loraAdapters, Promise promise);
    void removeLoraAdapters(double contextId, Promise promise);
    void getLoadedLoraAdapters(double contextId, Promise promise);
    void releaseContext(double contextId, Promise promise);
    void releaseAllContexts(Promise promise);
} 