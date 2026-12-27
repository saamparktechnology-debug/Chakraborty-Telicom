const { withGradleProperties } = require("expo/config-plugins");

/**
 * Enable BuildConfig generation for older Android libraries such as
 * react-native-bluetooth-classic on AGP 8+.
 */
module.exports = function withBuildConfig(config) {
  return withGradleProperties(config, (cfg) => {
    const key = "android.defaults.buildfeatures.buildconfig";
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === "property" && item.key === key),
    );
    cfg.modResults.push({
      type: "property",
      key,
      value: "true",
    });
    return cfg;
  });
};
