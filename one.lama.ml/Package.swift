// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "lama.one.ml",
    platforms: [
        .iOS(.v16)
    ],
    products: [
        .library(
            name: "LamaOneML",
            targets: ["LamaOneML"]
        ),
    ],
    dependencies: [
        .package(path: "vendor/mlx-swift")
    ],
    targets: [
        .target(
            name: "LamaOneML",
            dependencies: [
                .product(name: "MLX", package: "mlx-swift"),
                .product(name: "MLXNN", package: "mlx-swift")
            ],
            path: "ios/LamaOneML"
        )
    ]
) 
