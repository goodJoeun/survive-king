// 기존 웹 아이콘을 가장 가까운 픽셀로 확대한다. 스플래시와 적응형 아이콘은 여백을 둔다.
import { PNG } from 'pngjs';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const art = PNG.sync.read(readFileSync('public/icon-512.png'));
const android = 'android/app/src/main/res';
const ios = 'ios/App/App/Assets.xcassets';
function render(path, fraction, size) {
  const { width, height } = size ? { width: size, height: size } : PNG.sync.read(readFileSync(path));
  const edge = Math.round(Math.min(width, height) * fraction);
  const output = new PNG({ width, height });
  output.data.fill(art.data.subarray(0, 4));
  for (let y = 0; y < edge; y++) {
    for (let x = 0; x < edge; x++) {
      const p = Math.floor(y * art.height / edge) * art.width + Math.floor(x * art.width / edge);
      const q = (Math.floor((height - edge) / 2) + y) * width + Math.floor((width - edge) / 2) + x;
      output.data.writeUInt32LE(art.data.readUInt32LE(p * 4), q * 4);
    }
  }
  writeFileSync(path, PNG.sync.write(output, { colorType: 2 }));
}
for (const folder of readdirSync(android)) {
  if (/^mipmap-[a-z]+dpi$/.test(folder)) {
    for (const variant of ['', '_round', '_foreground']) {
      render(join(android, folder, 'ic_launcher' + variant + '.png'), variant === '_foreground' ? 0.66 : 0.9);
    }
  }
  if (/^drawable(?:-(?:land|port)-[a-z]+dpi)?$/.test(folder)) render(join(android, folder, 'splash.png'), 0.34);
}
render(join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1, 1024);
for (const suffix of ['', '-1', '-2']) render(join(ios, 'Splash.imageset/splash-2732x2732' + suffix + '.png'), 0.23, 2732);
