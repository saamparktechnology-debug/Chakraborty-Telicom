const { withProjectBuildGradle } = require("expo/config-plugins");

/**
 * Enable BuildConfig generation for older Android library modules (such as
 * react-native-bluetooth-classic) on AGP 9.0+.
 */
module.exports = function withBuildConfig(config) {
  return withProjectBuildGradle(config, (cfg) => {
    const marker = "// withBuildConfig-enabled";
    if (!cfg.modResults.contents.includes(marker)) {
      cfg.modResults.contents += `
${marker}
subprojects { subproject ->
  subproject.plugins.withId("com.android.library") {
    subproject.android {
      buildFeatures {
        buildConfig = true
      }
    }
  }
}
`;
    }
    return cfg;
  });
};
