const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// [withWindowsShortCxxPath]';
const ANCHOR = 'apply plugin: "expo-root-project"';

const SNIPPET = `${MARKER}
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
  def cxxDriveRoot = rootDir.toPath().root.toFile()
  subprojects { subproject ->
    subproject.plugins.withId('com.android.library') {
      subproject.android.externalNativeBuild.cmake.buildStagingDirectory = new File(cxxDriveRoot, ".nm-cxx/\${subproject.name}")
      subproject.android.defaultConfig.externalNativeBuild.cmake.arguments '-DCMAKE_OBJECT_PATH_MAX=200'
    }
    subproject.plugins.withId('com.android.application') {
      subproject.android.externalNativeBuild.cmake.buildStagingDirectory = new File(cxxDriveRoot, ".nm-cxx/\${subproject.name}")
      subproject.android.defaultConfig.externalNativeBuild.cmake.arguments '-DCMAKE_OBJECT_PATH_MAX=200'
    }
  }
}
`;

/**
 * Expo config plugin that shortens AGP's CMake/Ninja staging directory and caps
 * CMake object paths (`-DCMAKE_OBJECT_PATH_MAX=200`) on Windows so native C++
 * libraries and autolinked codegen targets do not exceed Windows' 260-character
 * MAX_PATH limit in Ninja.
 * Inserted before `expo-root-project` so it runs before subproject evaluation.
 * No-op on macOS and Linux.
 */
module.exports = function withWindowsShortCxxPath(config) {
  return withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      return mod;
    }
    if (!mod.modResults.contents.includes(MARKER)) {
      if (mod.modResults.contents.includes(ANCHOR)) {
        mod.modResults.contents = mod.modResults.contents.replace(
          ANCHOR,
          `${SNIPPET}\n${ANCHOR}`,
        );
      } else {
        mod.modResults.contents = `${mod.modResults.contents.trimEnd()}\n\n${SNIPPET}`;
      }
    }
    return mod;
  });
};
