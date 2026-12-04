/**
 * Postinstall patches for Windows Android CMake/Ninja builds:
 * 1. `react-native-libsodium/android/build.gradle`: pass `-DNODE_MODULES_DIR` as a
 *    forward-slash relative path (`../..`) to fix `Invalid character escape '\N'` and
 *    Windows 260-char MAX_PATH failures in Ninja.
 * 2. `react-native-gesture-handler/android/CMakeLists.txt` and
 *    `react-native-reanimated/Common/NativeView/CMakeLists.txt`: mirror parent-dir
 *    `..` C++ sources into `${CMAKE_CURRENT_BINARY_DIR}/s` so CMake 3.22 / Ninja 1.10
 *    on Windows doesn't expand `D_/NuclearMushroom_JIRA/...` past the 260-char MAX_PATH.
 */
const fs = require('node:fs');
const path = require('node:path');

const NODE_MODULES = path.join(__dirname, '..', 'node_modules');

function patchFile(relPath, replacements) {
  const fullPath = path.join(NODE_MODULES, relPath);
  if (!fs.existsSync(fullPath)) {
    return;
  }
  let content = fs.readFileSync(fullPath, 'utf8');
  let changed = false;

  for (const { targets, replacement } of replacements) {
    if (content.includes(replacement)) {
      continue;
    }
    const matched = targets.find((t) => content.includes(t));
    if (matched) {
      content = content.replace(matched, replacement);
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(fullPath, content, 'utf8');
    console.log(`[patch-windows-cmake] Patched ${relPath}`);
  }
}

patchFile(path.join('react-native-libsodium', 'android', 'build.gradle'), [
  {
    targets: [
      "return nodeModulesPath.toString().replace('\\\\', '/')",
      'return nodeModulesPath.toString()',
    ],
    replacement:
      "return baseDir.toPath().normalize().relativize(nodeModulesPath).toString().replace('\\\\', '/')",
  },
]);

patchFile(path.join('react-native-gesture-handler', 'android', 'CMakeLists.txt'), [
  {
    targets: [
      'file(GLOB_RECURSE rn_gesture_handler_SRCS RELATIVE ${CMAKE_CURRENT_SOURCE_DIR} CONFIGURE_DEPENDS ../shared/shadowNodes/*.cpp)',
      'file(GLOB_RECURSE rn_gesture_handler_SRCS CONFIGURE_DEPENDS ../shared/shadowNodes/*.cpp)',
    ],
    replacement:
      'file(COPY ../shared/shadowNodes/ DESTINATION ${CMAKE_CURRENT_BINARY_DIR}/sn)\nfile(GLOB_RECURSE rn_gesture_handler_SRCS CONFIGURE_DEPENDS ${CMAKE_CURRENT_BINARY_DIR}/sn/*.cpp)',
  },
]);

patchFile(path.join('react-native-reanimated', 'Common', 'NativeView', 'CMakeLists.txt'), [
  {
    targets: [
      'set(ANDROID_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../../android)\nset(CODEGEN_JNI_DIR ${ANDROID_DIR}/build/generated/source/codegen/jni)',
    ],
    replacement:
      'set(ANDROID_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../../android)\nfile(COPY ${ANDROID_DIR}/build/generated/source/codegen/jni/ DESTINATION ${CMAKE_CURRENT_BINARY_DIR}/cg)\nset(CODEGEN_JNI_DIR ${CMAKE_CURRENT_BINARY_DIR}/cg)',
  },
]);
