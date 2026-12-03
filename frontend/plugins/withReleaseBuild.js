const { withAppBuildGradle, withGradleProperties } = require("@expo/config-plugins");

/**
 * The release build for the Play Store. R8 shrinks and obfuscates the Java/Kotlin
 * code, and the native debug symbols are kept in the bundle. Together these stop
 * Play Console from showing "No deobfuscation file" and "no symbol table" warnings
 * when we upload. Shrinking resources stays off to keep the change small.
 */
module.exports = function withReleaseBuild(config) {
  config = withGradleProperties(config, (cfg) => {
    const set = (key, value) => {
      const existing = cfg.modResults.find((item) => item.type === "property" && item.key === key);
      if (existing) existing.value = value;
      else cfg.modResults.push({ type: "property", key, value });
    };
    set("android.enableMinifyInReleaseBuilds", "true");
    set("android.enableShrinkResourcesInReleaseBuilds", "false");
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== "groovy") return cfg;
    const source = cfg.modResults.contents;
    if (source.includes("debugSymbolLevel")) return cfg;
    cfg.modResults.contents = source.replace(
      /(buildTypes\s*\{[\s\S]*?\brelease\s*\{)/,
      "$1\n            ndk {\n                debugSymbolLevel 'FULL'\n            }",
    );
    return cfg;
  });

  return config;
};
