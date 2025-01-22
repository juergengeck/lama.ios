module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      '@babel/plugin-transform-nullish-coalescing-operator',
      [
        'module-resolver',
        {
          root: ['.', '..'],
          alias: {
            '@app': './app',
            '@src': './src',
            '@': './src',
            '@refinio/one.core': '../one.core',
            '@refinio/one.models': '../one.models',
            '@refinio/one.leute': '../one.leute'
          },
          extensions: [
            '.ios.ts',
            '.android.ts',
            '.ts',
            '.ios.tsx',
            '.android.tsx',
            '.tsx',
            '.jsx',
            '.js',
            '.json'
          ],
          symlinks: true
        }
      ]
    ]
  };
}; 