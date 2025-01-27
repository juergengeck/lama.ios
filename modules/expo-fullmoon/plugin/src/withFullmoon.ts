import { ConfigPlugin, createRunOncePlugin } from '@expo/config-plugins';

const pkg = require('../../package.json');

const withFullmoon: ConfigPlugin = (config) => {
  return config;
};

export default createRunOncePlugin(withFullmoon, pkg.name, pkg.version); 