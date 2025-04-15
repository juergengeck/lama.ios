package com.rnllama;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.facebook.react.TurboReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import com.facebook.react.turbomodule.core.interfaces.TurboModule;

import java.util.HashMap;
import java.util.Map;

/**
 * Provider for the RNLlamaModule that handles TurboModule registration.
 */
public class RNLlamaModuleProvider extends TurboReactPackage {
    @Nullable
    @Override
    public NativeModule getModule(String name, ReactApplicationContext reactContext) {
        if (name.equals(RNLlamaModule.NAME)) {
            return new RNLlamaModule(reactContext);
        }
        return null;
    }

    @Override
    public ReactModuleInfoProvider getReactModuleInfoProvider() {
        return () -> {
            final Map<String, ReactModuleInfo> moduleInfos = new HashMap<>();
            
            // The true parameter for isTurboModule indicates this module supports TurboModule
            boolean isTurboModule = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED;
            
            moduleInfos.put(
                RNLlamaModule.NAME,
                new ReactModuleInfo(
                    RNLlamaModule.NAME,
                    RNLlamaModule.NAME,
                    false, // canOverrideExistingModule
                    false, // needsEagerInit
                    true, // hasConstants
                    false, // isCxxModule
                    isTurboModule // isTurboModule
                )
            );
            
            return moduleInfos;
        };
    }
} 