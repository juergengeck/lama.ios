#pragma once

// C++17 compatibility workaround for missing __construct_at function
// This must be included before any standard library headers that might use __construct_at

#if __cplusplus < 202002L && defined(__clang__)

#include <new>
#include <utility>

namespace std {
    template<class T, class... Args>
    constexpr T* __construct_at(T* location, Args&&... args) {
        return ::new (static_cast<void*>(location)) T(std::forward<Args>(args)...);
    }
}

#endif 