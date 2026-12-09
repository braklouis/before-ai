import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const RUNTIME_FILES = [
  'sites.js',
  'storage.js',
  'i18n.js',
  'background.js',
  'content-reddit.js',
  'content-search-fallback.js',
  'content_detector.js',
  'popup.html',
  'popup.css',
  'popup.js',
  '_locales/en/messages.json',
  '_locales/zh_CN/messages.json',
];

const STANDARD_ICONS = [
  'icons/icon-16.png',
  'icons/icon-32.png',
  'icons/icon-48.png',
  'icons/icon-128.png',
  'icons/icon-off-16.png',
  'icons/icon-off-32.png',
  'icons/icon-off-48.png',
  'icons/icon-off-128.png',
  'icons/icon-after-16.png',
  'icons/icon-after-32.png',
  'icons/icon-after-48.png',
  'icons/icon-after-128.png',
];

const SAFARI_EXTRA_ICONS = [
  'icons/icon-256.png',
  'icons/icon-512.png',
  'icons/icon-1024.png',
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function resetDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

function copyRuntimeFiles(targetDir, iconFiles) {
  for (const rel of [...RUNTIME_FILES, ...iconFiles]) {
    const src = path.join(ROOT_DIR, rel);
    const dst = path.join(targetDir, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required file: ${rel}`);
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function zipDirectory(sourceDir, outZipPath) {
  fs.rmSync(outZipPath, { force: true });
  execFileSync('zip', ['-r', '-q', outZipPath, '.'], {
    cwd: sourceDir,
    stdio: 'inherit',
  });
}

function buildChrome(baseManifest, version) {
  const outDir = path.join(DIST_DIR, 'chrome');
  const zipPath = path.join(DIST_DIR, `before-ai-chrome-v${version}.zip`);

  resetDir(outDir);
  copyRuntimeFiles(outDir, STANDARD_ICONS);
  writeJson(path.join(outDir, 'manifest.json'), baseManifest);
  zipDirectory(outDir, zipPath);

  console.log(`[chrome] Built ${path.relative(ROOT_DIR, zipPath)}`);
}

function buildFirefox(baseManifest, version) {
  const outDir = path.join(DIST_DIR, 'firefox');
  const zipPath = path.join(DIST_DIR, `before-ai-firefox-v${version}.zip`);
  const override = readJson(path.join(ROOT_DIR, 'manifests/firefox.json'));

  const manifest = {
    ...baseManifest,
    ...override,
  };

  resetDir(outDir);
  copyRuntimeFiles(outDir, STANDARD_ICONS);
  writeJson(path.join(outDir, 'manifest.json'), manifest);
  zipDirectory(outDir, zipPath);

  console.log(`[firefox] Built ${path.relative(ROOT_DIR, zipPath)}`);
}

function patchInfoPlist(plistPath) {
  if (!fs.existsSync(plistPath)) return;
  let xml = fs.readFileSync(plistPath, 'utf8');

  if (!xml.includes('ITSAppUsesNonExemptEncryption')) {
    xml = xml.replace(
      '</dict>\n</plist>',
      '\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>'
    );
  }
  if (!xml.includes('CFBundleDisplayName')) {
    xml = xml.replace(
      '</dict>\n</plist>',
      '\t<key>CFBundleDisplayName</key>\n\t<string>Before AI</string>\n</dict>\n</plist>'
    );
  }
  fs.writeFileSync(plistPath, xml, 'utf8');
}

function patchXcprojWithPrivacyManifest(xcprojPath) {
  if (!fs.existsSync(xcprojPath)) return;
  let text = fs.readFileSync(xcprojPath, 'utf8');
  if (text.includes('PrivacyInfo.xcprivacy')) return;

  // Insert PrivacyInfo.xcprivacy under Shared (App)/Resources right after Script.js
  text = text.replace(
    /(\{\s*"path":\s*"Script\.js",\s*"target-membership":\s*\[\s*"Before AI \(iOS\)\/resources",\s*"Before AI \(macOS\)\/resources",\s*\],?\s*\},)/,
    `$1 {\n              "path": "PrivacyInfo.xcprivacy",\n              "target-membership": [\n                "Before AI (iOS)/resources",\n                "Before AI (macOS)/resources",\n              ],\n            },`
  );

  // Insert PrivacyInfo.xcprivacy under Shared (Extension)/Resources right after Resources/popup.js
  text = text.replace(
    /(\{\s*"path":\s*"Resources\/popup\.js",\s*"target-membership":\s*\[\s*"Before AI Extension \(iOS\)\/resources",\s*"Before AI Extension \(macOS\)\/resources",\s*\],?\s*\},)/,
    `$1 {\n              "path": "Resources/PrivacyInfo.xcprivacy",\n              "target-membership": [\n                "Before AI Extension (iOS)/resources",\n                "Before AI Extension (macOS)/resources",\n              ],\n            },`
  );

  fs.writeFileSync(xcprojPath, text, 'utf8');
}

function applySafariOverrides(safariProjectParent) {
  const projectDir = path.join(safariProjectParent, 'Before AI');
  const overridesDir = path.join(ROOT_DIR, 'safari-overrides');

  const fileMappings = [
    ['Main.html', path.join(projectDir, 'Shared (App)/Resources/Base.lproj/Main.html')],
    ['Style.css', path.join(projectDir, 'Shared (App)/Resources/Style.css')],
    ['Script.js', path.join(projectDir, 'Shared (App)/Resources/Script.js')],
    ['ViewController.swift', path.join(projectDir, 'Shared (App)/ViewController.swift')],
    ['PrivacyInfo.xcprivacy', path.join(projectDir, 'Shared (App)/Resources/PrivacyInfo.xcprivacy')],
    ['PrivacyInfo.xcprivacy', path.join(projectDir, 'Shared (Extension)/Resources/PrivacyInfo.xcprivacy')],
  ];

  for (const [srcName, dstPath] of fileMappings) {
    const srcPath = path.join(overridesDir, srcName);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`Missing Safari override file: safari-overrides/${srcName}`);
    }
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.copyFileSync(srcPath, dstPath);
  }

  patchInfoPlist(path.join(projectDir, 'iOS (App)/Info.plist'));
  patchInfoPlist(path.join(projectDir, 'macOS (App)/Info.plist'));
  patchXcprojWithPrivacyManifest(path.join(projectDir, 'Before AI.xcodeproj/project.xcproj'));
}

function buildSafari(baseManifest) {
  const outDir = path.join(DIST_DIR, 'safari-web-ext');
  const safariProjectParent = path.join(ROOT_DIR, 'safari');
  const override = readJson(path.join(ROOT_DIR, 'manifests/safari.json'));

  const manifest = {
    ...baseManifest,
    ...override,
  };

  resetDir(outDir);
  copyRuntimeFiles(outDir, [...STANDARD_ICONS, ...SAFARI_EXTRA_ICONS]);
  writeJson(path.join(outDir, 'manifest.json'), manifest);

  fs.mkdirSync(safariProjectParent, { recursive: true });
  execFileSync(
    'xcrun',
    [
      'safari-web-extension-converter',
      '--project-location',
      safariProjectParent,
      '--app-name',
      'Before AI',
      '--bundle-identifier',
      'io.github.braklouis.before-ai',
      '--swift',
      '--copy-resources',
      '--no-open',
      '--no-prompt',
      '--force',
      outDir,
    ],
    {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    }
  );

  applySafariOverrides(safariProjectParent);
  console.log('[safari] Generated & configured Xcode project in safari/Before AI/Before AI.xcodeproj');
}

function parseTargets(argv) {
  const valid = new Set(['chrome', 'firefox', 'safari']);
  const requested = new Set();

  for (const arg of argv) {
    if (arg.startsWith('--target=')) {
      for (const part of arg.slice('--target='.length).split(',')) {
        const name = part.trim().toLowerCase();
        if (!name) continue;
        if (!valid.has(name)) {
          throw new Error(`Unknown build target: ${name}`);
        }
        requested.add(name);
      }
    }
  }

  if (requested.size === 0) {
    return ['chrome', 'firefox', 'safari'];
  }
  return Array.from(requested);
}

function main() {
  const targets = parseTargets(process.argv.slice(2));
  const baseManifest = readJson(path.join(ROOT_DIR, 'manifest.json'));
  const version = baseManifest.version;
  fs.mkdirSync(DIST_DIR, { recursive: true });

  if (targets.includes('chrome')) buildChrome(baseManifest, version);
  if (targets.includes('firefox')) buildFirefox(baseManifest, version);
  if (targets.includes('safari')) buildSafari(baseManifest);
}

main();
