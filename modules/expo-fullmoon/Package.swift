// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "ExpoFullmoon",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "ExpoFullmoon",
            targets: ["ExpoFullmoon"]
        )
    ],
    dependencies: [],
    targets: [
        .target(
            name: "ExpoFullmoon",
            dependencies: [],
            path: "Sources/ExpoFullmoon"
        )
    ]
) 
