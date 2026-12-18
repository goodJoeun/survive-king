import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const read = (file) => readFileSync(file, 'utf8');
const config = JSON.parse(read('capacitor.config.json'));
assert(!config.server?.url, '개발 서버 주소는 앱에 넣지 않는다');
const android = 'android/app/src/main/assets';
const ios = 'ios/App/App';
const files = readdirSync(config.webDir, { recursive: true }).filter(f => statSync(join(config.webDir, f)).isFile());
assert(files.includes('index.html'));
for (const file of files) {
  const source = readFileSync(join(config.webDir, file));
  if (/\.(js|css|html)$/.test(file)) {
    assert.doesNotMatch(source.toString(), /fonts\.(googleapis|gstatic)\.com|_vercel\/insights/);
  }
  for (const dir of [android, ios]) {
    assert(source.equals(readFileSync(join(dir,'public',file))), '동기화 필요 ' + file);
  }
}
for (const font of ['Galmuri11', 'black-han-sans-korean', 'gaegu-korean']) {
  assert(files.some(f => f.includes(font) && f.endsWith('.woff2')), font);
}
const plugins = JSON.parse(read(android + '/capacitor.plugins.json')).map(p => p.pkg);
const swift = read('ios/App/CapApp-SPM/Package.swift');
for (const pkg of ['@capacitor/app','@capacitor/filesystem','@capacitor/haptics','@capacitor/share']) {
  assert(plugins.includes(pkg) && swift.includes(pkg), pkg);
}
assert(read('android/app/build.gradle').includes('applicationId "' + config.appId + '"'));
assert(read('ios/App/App.xcodeproj/project.pbxproj').includes('PRODUCT_BUNDLE_IDENTIFIER = ' + config.appId + ';'));
assert(read(ios + '/PrivacyInfo.xcprivacy').includes('C617.1'));
assert(read('ios/App/App.xcodeproj/project.pbxproj').includes('PrivacyInfo.xcprivacy in Resources'));
assert(read('android/app/src/main/res/xml/file_paths.xml').includes('path="island-card/"'));
console.log('Android · iOS 동기화 확인 완료. 웹 파일 ' + files.length + '개, 네이티브 플러그인 4개, 글꼴과 공유 설정 확인.');
