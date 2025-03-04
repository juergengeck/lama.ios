cmake_minimum_required(VERSION 3.13)

# Set the project name
project(udpdirectmodule)

# Find the React Native package
find_package(ReactAndroid REQUIRED CONFIG)

# Add the JSI library
add_library(udpdirectmodule_jni SHARED
    UDPDirectModule.cpp
)

# Include directories
target_include_directories(udpdirectmodule_jni PRIVATE
    "${NODE_MODULES_DIR}/react-native/ReactCommon"
    "${NODE_MODULES_DIR}/react-native/ReactCommon/callinvoker"
    "${NODE_MODULES_DIR}/react-native/ReactAndroid/src/main/jni/react/jni"
)

# Link libraries
target_link_libraries(udpdirectmodule_jni
    ReactAndroid::jsi
    ReactAndroid::reactnativejni
    ReactAndroid::react_nativemodule_core
    android
    log
)

# Set C++ standard
set_target_properties(udpdirectmodule_jni PROPERTIES
    CXX_STANDARD 17
    CXX_STANDARD_REQUIRED ON
    CXX_EXTENSIONS OFF
)

# Install the library
install(TARGETS udpdirectmodule_jni
    LIBRARY DESTINATION ${CMAKE_INSTALL_LIBDIR}
) 