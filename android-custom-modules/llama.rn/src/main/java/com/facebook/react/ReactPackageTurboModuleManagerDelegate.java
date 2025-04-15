package com.facebook.react;

import androidx.annotation.Nullable;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.turbomodule.core.interfaces.TurboModule;
import com.facebook.react.turbomodule.core.TurboModuleManagerDelegate;

import com.rnllama.BuildConfig;
import com.rnllama.RNLlamaModule;
import com.facebook.react.turbomodule.core.interfaces.NativeRNLlamaSpec;

/**
 * This class registers the RNLlama TurboModule with React Native's TurboModule system.
 * It should only be used when the new architecture is enabled.
 */
public class ReactPackageTurboModuleManagerDelegate extends TurboModuleManagerDelegate {
    protected static final boolean IS_NEW_ARCHITECTURE_ENABLED = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED;

    @Nullable
    @Override
    public TurboModule getModule(String name, ReactApplicationContext reactContext) {
        if (name.equals(RNLlamaModule.NAME)) {
            return new RNLlamaModule(reactContext);
        }
        return null;
    }
} 