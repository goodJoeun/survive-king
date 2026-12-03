import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import subsetFont from 'subset-font';

/**
 * 배포 빌드(`vite build`)에서만 Galmuri 글꼴을 게임이 실제로 쓰는 글자로 줄인다.
 *
 * Galmuri woff2 세 벌(약 1.1MB)이 첫 방문 전송량의 2/3를 차지하는데,
 * 게임 문구에 쓰이는 한글은 11,172자 중 천여 자뿐이다.
 * - src/ 의 소스·문구 파일과 index.html 에 나오는 글자를 모두 모은다.
 *   문구를 바꾸면 다음 빌드에 자동으로 반영되므로 따로 관리할 목록이 없다.
 * - CSS 의 `galmuri/dist/*.woff2` 경로를 줄인 파일로 바꿔 끼운다. dev 서버는 원본을 그대로 쓴다.
 * - 줄인 파일도 Vite가 내용 해시로 이름을 붙이므로, 문구가 바뀌면 파일명이 바뀌어
 *   /assets/* 의 immutable 캐시(vercel.json)와 충돌하지 않는다.
 * - 빠진 글자가 있어도 --pixel 글꼴 목록의 다음 글꼴(맑은 고딕 등)로 보일 뿐 깨지지 않는다.
 */

const SOURCE_FILE = /\.(tsx?|ya?ml|css|json|html)$/;
const FONT_REF = /galmuri\/dist\/([\w-]+\.woff2)/g;

/** 소스에 없어도 화면에 나올 수 있는 글자: 출력 가능한 ASCII 전체, 라틴-1 기호, 한글 낱자모. */
function baseCharacters(): string {
  let s = '';
  const add = (from: number, to: number) => {
    for (let c = from; c <= to; c++) s += String.fromCodePoint(c);
  };
  add(0x20, 0x7e);
  add(0xa0, 0xff);
  add(0x3131, 0x318e);
  return s;
}

async function collectText(root: string): Promise<string> {
  const files = (await readdir(path.join(root, 'src'), { recursive: true }))
    .filter((f) => SOURCE_FILE.test(f))
    .map((f) => path.join(root, 'src', f));
  files.push(path.join(root, 'index.html'));
  const texts = await Promise.all(files.map((f) => readFile(f, 'utf8')));
  return texts.join('');
}

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;

export function galmuriSubset(): Plugin {
  return {
    name: 'galmuri-subset',
    apply: 'build',
    async config(config) {
      const root = path.resolve(config.root ?? process.cwd());
      const fontDir = path.join(root, 'node_modules', 'galmuri', 'dist');
      const outDir = path.join(root, 'node_modules', '.cache', 'galmuri-subset');

      const text = await collectText(root);
      const fonts = [...new Set([...text.matchAll(FONT_REF)].map((m) => m[1]))];
      if (fonts.length === 0) return;

      const chars = new Set(baseCharacters());
      for (const ch of text) if (ch.codePointAt(0)! >= 0x80) chars.add(ch);
      const charset = [...chars].join('');

      await rm(outDir, { recursive: true, force: true });
      await mkdir(outDir, { recursive: true });
      const lines = await Promise.all(
        fonts.map(async (file) => {
          const original = await readFile(path.join(fontDir, file));
          const subset = await subsetFont(original, charset, { targetFormat: 'woff2' });
          await writeFile(path.join(outDir, file), subset);
          return `  ${file}: ${kb(original.length)} → ${kb(subset.length)}`;
        }),
      );
      console.log(`[galmuri-subset] ${chars.size}자로 글꼴을 줄였다\n${lines.join('\n')}`);

      const target = outDir.replace(/\\/g, '/');
      return {
        resolve: {
          alias: [{ find: /^(?:.*\/)?galmuri\/dist\/([\w-]+\.woff2)$/, replacement: `${target}/$1` }],
        },
      };
    },
  };
}
