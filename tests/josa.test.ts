import { describe, expect, it } from 'vitest';
import { fixJosa } from '../src/survival/journal';

describe('조사 보정', () => {
  it('받침 유무에 맞춰 병기 조사를 고른다', () => {
    expect(fixJosa('야자숲을(를) 발견했다')).toBe('야자숲을 발견했다');
    expect(fixJosa('정글을(를) 발견했다')).toBe('정글을 발견했다');
    expect(fixJosa('해변을(를) 발견했다')).toBe('해변을 발견했다');
    expect(fixJosa('동굴이(가) 무너졌다')).toBe('동굴이 무너졌다');
    expect(fixJosa('산 정상을(를) 봤다')).toBe('산 정상을 봤다');
    expect(fixJosa('난파선와(과) 바다')).toBe('난파선과 바다');
    expect(fixJosa('레오와(과) 헤어졌다')).toBe('레오와 헤어졌다');
    expect(fixJosa('라이터을(를) 잃었다')).toBe('라이터를 잃었다');
  });
});
