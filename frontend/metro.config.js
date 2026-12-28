const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Gradle rewrites these folders all the time (also when an editor syncs the
// Android project). They hold no app code, and watching them keeps Metro busy.
config.resolver.blockList = [
  ...[config.resolver.blockList ?? []].flat(),
  /[\\/]\.gradle[\\/]/,
  /[\\/]\.cxx[\\/]/,
  /[\\/]android[\\/](?:.*[\\/])?build[\\/]/,
];

module.exports = config;
