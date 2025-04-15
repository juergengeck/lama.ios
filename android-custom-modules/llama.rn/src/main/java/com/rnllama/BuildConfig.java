package com.rnllama;

/**
 * Build configuration for the RNLlama module.
 * This class contains build-time constants that affect module behavior.
 */
public class BuildConfig {
    /**
     * Flag to enable the new architecture (TurboModule) support.
     * This should be consistent with the app's configuration.
     */
    public static final boolean IS_NEW_ARCHITECTURE_ENABLED = true;
    
    /**
     * Module version number - should match package.json
     */
    public static final String VERSION_NAME = "0.5.4";
} 