const { withUDPModule } = require('./udp-module-plugin');

// Import the existing app.json configuration
const config = require('./app.json');

// Export the configuration with the UDPModule plugin
module.exports = withUDPModule(config); 