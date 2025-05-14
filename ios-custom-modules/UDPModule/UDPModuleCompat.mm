/**
 * UDPModuleCompat.mm
 * 
 * Compatibility file for UDPModule to ensure proper inclusion of C++ standard library headers
 * when building with newer Xcode versions that might have different C++ standards support.
 */

#include "UDPModuleCompat.h"

// This file exists primarily to ensure proper linking of C++ standard library features
// needed by TurboModules. The implementation is intentionally minimal since the real
// functionality is in the header file.

namespace UDPModule {
namespace Compat {

// Simple function to verify the compatibility layer works
bool VerifyCompatibilityLayerWorks() {
    return true;
}

}} // namespace UDPModule::Compat 