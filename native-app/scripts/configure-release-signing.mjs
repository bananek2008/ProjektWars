import fs from 'node:fs';

const gradleFile = 'android/app/build.gradle';
if (!fs.existsSync(gradleFile)) throw new Error('Generated Android app/build.gradle was not found.');
let source = fs.readFileSync(gradleFile, 'utf8');
const buildTypesMarker = 'buildTypes {';
const buildTypesIndex = source.indexOf(buildTypesMarker);
if (buildTypesIndex < 0) throw new Error('Could not find Android buildTypes block.');

if (!source.includes('signingConfigs { release {')) {
  const signingBlock = [
    'signingConfigs {',
    '  release {',
    '    storeFile file(System.getenv("ANDROID_SIGNING_KEYSTORE_PATH"))',
    '    storePassword System.getenv("ANDROID_SIGNING_STORE_PASSWORD")',
    '    keyAlias System.getenv("ANDROID_SIGNING_KEY_ALIAS")',
    '    keyPassword System.getenv("ANDROID_SIGNING_KEY_PASSWORD")',
    '    storeType System.getenv("ANDROID_SIGNING_STORE_TYPE") ?: "PKCS12"',
    '  }',
    '}',
    '',
  ].join('\n');
  source = source.slice(0, buildTypesIndex) + signingBlock + source.slice(buildTypesIndex);
}

const typesIndex = source.indexOf(buildTypesMarker);
const releaseIndex = source.indexOf('release {', typesIndex);
if (releaseIndex < 0) throw new Error('Could not find release build type.');
let depth = 0;
let releaseEnd = -1;
for (let i = source.indexOf('{', releaseIndex); i < source.length; i++) {
  if (source[i] === '{') depth++;
  if (source[i] === '}') {
    depth--;
    if (depth === 0) { releaseEnd = i; break; }
  }
}
if (releaseEnd < 0) throw new Error('Could not parse release build type braces.');
let releaseBlock = source.slice(releaseIndex, releaseEnd + 1);
if (/signingConfig\s+signingConfigs\.\w+/.test(releaseBlock)) {
  releaseBlock = releaseBlock.replace(/signingConfig\s+signingConfigs\.\w+/, 'signingConfig signingConfigs.release');
} else {
  releaseBlock = releaseBlock.replace('release {', 'release {\n            signingConfig signingConfigs.release');
}
source = source.slice(0, releaseIndex) + releaseBlock + source.slice(releaseEnd + 1);
fs.writeFileSync(gradleFile, source);
console.log('Android release build configured with the persistent PKCS12 signing key.');
