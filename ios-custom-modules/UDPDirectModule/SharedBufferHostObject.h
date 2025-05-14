/**
 * ========================================================================
 * IMPORTANT: iOS CUSTOM MODULES STAGING AREA
 * ========================================================================
 * 
 * This file is part of the ios-custom-modules directory which serves as a 
 * STAGING AREA for Expo prebuild process. 
 * 
 * During the Expo prebuild process, files from this directory will be copied 
 * into the generated iOS project. This allows us to maintain custom native 
 * modules separately from the auto-generated iOS code.
 * 
 * DO NOT modify files directly in the generated iOS project as those changes
 * will be overwritten on subsequent prebuilds. Instead, make changes here
 * and then run the prebuild process again.
 * 
 * ========================================================================
 * 
 * SharedBufferHostObject.h - Header for the SharedBuffer JSI host object
 * This file defines a JavaScript Interface (JSI) host object that provides
 * direct access to native memory buffers for high-performance data transfer.
 */

#pragma once

// Include our compatibility headers first
#include "UDPDirectModuleCompat.h"

// Only include implementation in C++ contexts
#ifdef __cplusplus

/**
 * SharedBufferHostObject - JSI Host Object for direct buffer management
 *
 * This class provides a JSI interface to access native buffers directly
 * from JavaScript with minimal overhead. It uses the UDPDirectModuleObjC
 * class to manage buffer lifecycle.
 */
class SharedBufferHostObject : public facebook::jsi::HostObject {
public:
    /**
     * Constructor
     * 
     * @param rt JSI runtime
     * @param module Pointer to the Objective-C module
     * @param bufferId ID of the buffer to wrap
     */
    SharedBufferHostObject(facebook::jsi::Runtime& rt, 
                          UDPDirectModuleObjCPointer module, 
                          int bufferId);
    
    /**
     * Destructor - releases the buffer if it hasn't been released already
     */
    ~SharedBufferHostObject();
    
    //
    // JSI HostObject interface
    //
    
    /**
     * Get the names of properties available on this host object
     * 
     * @param rt JSI runtime
     * @return Vector of property names
     */
    std::vector<facebook::jsi::PropNameID> getPropertyNames(facebook::jsi::Runtime& rt) override;
    
    /**
     * Get the value of a property
     * 
     * @param rt JSI runtime
     * @param name Name of the property to get
     * @return Value of the property
     */
    facebook::jsi::Value get(facebook::jsi::Runtime& rt, const facebook::jsi::PropNameID& name) override;
    
    /**
     * Set the value of a property
     * 
     * @param rt JSI runtime
     * @param name Name of the property to set
     * @param value New value for the property
     */
    void set(facebook::jsi::Runtime& rt, const facebook::jsi::PropNameID& name, const facebook::jsi::Value& value) override;

    /**
     * Get the buffer ID
     * 
     * @return Buffer ID
     */
    int getBufferId() const { return bufferID_; }

private:
    /** Pointer to the Objective-C module */
    UDPDirectModuleObjCPointer module_;
    
    /** Buffer identifier */
    int bufferID_;
    
    /** Flag indicating whether the buffer has been released */
    bool isReleased_;
    
    /** Size of the buffer */
    size_t size_;
};

#endif // __cplusplus 