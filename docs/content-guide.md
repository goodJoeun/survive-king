# 콘텐츠 작성 가이드 (사건·물건·엔딩)

기획자가 코드를 고치지 않고 `src/content/` 의 YAML만 수정해 사건을 추가·조정할 수 있습니다.
저장하면 개발 서버가 바로 다시 읽고, 데이터 오류는 브라우저 콘솔과 `npm test`에 표시됩니다.

## 사건 카드 예시

```yaml
- id: D1                     # 고유 id (연쇄에서 참조)
  cat: D                     # A~I 기획안 분류, L 상륙, X 연쇄 전용
  title: 수평선의 연기
  text: 멀리 배 연기가 보인다. 금방 지나갈 것 같다.
  tone: good                 # good | bad | neutral (불운 보정에 쓰임)
  when: { dayMin: 10, weather: [sunny, cloudy] }   # 등장 조건 (전부 AND)
  weight: 2                  # 뽑기 가중치 (기본 1)
  repeat: 5                  # 반복형: 5일 뒤 다시 나올 수 있음. 없으면 한 판에 한 번
  choices:
    - label: 조명탄을 쏜다
      need: { has: flare }   # 조건이 안 맞으면 선택지가 아예 숨는다 (숨은 선택지)
      use: flare             # 고르는 순간 사용 횟수 1 소모 (조명탄은 10% 불발)
      check:                 # 확률 판정 → ok / fail (crit / fumble 은 선택)
        base: 70
        kind: luck           # physical(몸) / social(설득) / luck(운) / normal
        mods: [{ facility: signal_tower, add: 15 }]
      ok:
        text: 붉은 빛이 하늘을 갈랐다. 배가 멈칫했다!
        fx: [{ chain: D2, delay: 0 }]
      fail:
        text: 불발. 조명탄도 나를 버렸다.
        fx: [{ mental: -8 }, { moment: 결정적인 순간에 조명탄 불발 }]
    - label: 숨어서 지켜본다
      out:                   # 판정 없는 결과
        text: 깃발에 해골이 그려져 있었다.
        fx: [{ chain: D3, delay: 1 }]
```

그 밖의 키:

- `priority: true` — 조건이 맞으면 그날 반드시 등장 (폭풍, 첫 회의 등)
- `time: morning` — 행동 전에 등장 (기본은 행동 뒤 저녁)
- `trigger: true` — 무작위로 뽑히지 않고 연쇄로만 등장
- `actor: any | prefer:thief | lazy` — 사건 주인공 동료. 문장에서 `{actor}` 로 이름을 쓴다. `{pet}` 은 반려동물 이름
- `fx` (사건 레벨) — 카드가 나타나는 순간 적용
- `scene: camp | beach | palm | jungle | cave | peak | wreck` — 사건 카드 위 도트 무대의 배경. 안 적으면 `when` 의 `today` 중 오늘 실제로 한 행동의 구역 → 분류 기본값(B 탐험은 오늘 마지막으로 간 구역, C 바다·D 구조는 해변, 나머지는 캠프) 순으로 고른다. 연쇄 전용 사건처럼 장소가 문장에만 나오는 카드에 적어 주세요
- 결과에 `pick: [{ w: 2, text, fx }, …]` — 가중치 무작위 결과, `cases: [{ when: 조건, text, fx }, …]` — 조건 분기
- 대성공·대실패 결과를 따로 적지 않으면 대성공은 좋은 수치 ×1.5, 대실패는 나쁜 수치 ×1.5 + 체력 -5

## 조건 키 (`when`, `need`, `mods`, `cases.when`, `if`)

| 키 | 뜻 |
|---|---|
| `dayMin` / `dayMax` | 날짜 범위 |
| `weather: [sunny, cloudy, rain, storm, hot, fog]` | 오늘 날씨 중 하나 |
| `has` / `hasAny` / `lacks` | 물건 보유 (배열이면 전부 / 하나라도 / 없음) |
| `facility` / `facilityAny` / `noFacility` | 시설 |
| `zone` / `noZone` | 발견한 구역 (beach, palm, jungle, cave, peak, wreck) |
| `today: [explore:cave, gather:palm, at:beach, fish, signal, rest, dig]` | 오늘 한 행동 |
| `people` / `peopleMax` | 전체 인원(주인공 포함) |
| `pet: dog / cat / any`, `noPet` | 반려동물 |
| `status` / `noStatus` | 상태이상 (injury, heatstroke, poisoning, infection, depression) |
| `hpMax` `hpMin` `mentalMax` `mentalMin` | 주인공 게이지 |
| `res: { food: 3 }` / `resMax: { food: 2 }` | 자원 최소·최대 |
| `flag` / `noFlag` / `flagMin: { monkeyDeal: 2 }` | 판 안의 표시 |
| `timer` / `noTimer` | 기한 있는 표시 (예: 상어 출몰) |
| `rule` / `noRule` / `rulesMin` / `rulesMax` | 공동체 규칙 |
| `trait` / `actorTrait` | 동료 성향 (diligent, lazy, thief, liar) |
| `drifted`, `stage`, `path`, `job` | 표류 시작, 거점 단계, 갈림길, 직업 |
| `chance: 0.3` | 무작위 관문 |
| `any: [조건, …]`, `not: 조건` | 또는 / 아님 |

## 효과 키 (`fx`)

| 효과 | 예 |
|---|---|
| 자원 | `{ res: { food: 2, water: -1 } }` (water, food, ramen, rice, wood, materials, gold) |
| 주인공 게이지 | `{ hp: -5 }` `{ mental: 10 }` `{ hunger: 10 }` `{ thirst: 10 }` |
| 모두 / 동료 | `{ allHp: 5 }` `{ allMental: 10 }` `{ compMental: -5 }` `{ trust: -8 }` |
| 상태이상 | `{ status: injury }` `{ cure: injury }` |
| 물건 | `{ gain: rope }` `{ gain: random }` `{ gain: wreck }` `{ gain: lost }` `{ lose: random }` `{ use: flare }` |
| 연쇄 | `{ chain: D2, delay: 0 }` (0 = 오늘 바로, `[3, 6]` = 3~6일 뒤 무작위) |
| 표시 | `{ flag: oldMap }` `{ flag: boat, value: 2 }` `{ inc: monkeyDeal }` `{ unflag: sos }` `{ timer: shark, days: 3 }` |
| 동료 | `{ join: generic }` (generic, crew, cook, expert, hermit), `{ join: generic, count: 2 }`, `{ leave: actor }`, `{ reveal: actor }` |
| 공동체 | `{ rule: ration }` |
| 섬·거점 | `{ discoverZone: all }` `{ facility: shelter }` `{ breakFacility: random }` `{ spring: safe }` |
| 반려동물 | `{ pet: lose / return / die }` |
| 운 | `{ curse: 7 }` (불운) `{ blessing: 3 }` (대실패 없음) `{ moment: 엔딩에 남길 한 줄 }` |
| 행동 | `{ actions: -1 }` (오늘, 아침 사건용) `{ skipActions: 1 }` (내일) |
| 날씨·엔딩 | `{ weatherNext: storm }` `{ ending: pirate }` (`rescue` 는 상황에 맞는 구조 엔딩으로 자동 선택) |
| 도감 | `{ found: pot }` — 물건의 **숨은 용도**를 발견했다고 기록 (다음 판 배에서 힌트) |
| 조건부 | `{ if: { has: pot }, fx: [ … ], else: [ … ] }` |

## 체크리스트 (기획안 '다양성 기준')

- 물건마다 쓰임이 둘 이상이고, 전용 사건이 하나 이상 있다 → `found:` 로 숨은 용도를 발견하게 해 주세요.
- 사건마다 선택지가 2~4개이고, 그중 하나 이상은 특정 물건·상태·규칙이 있어야 열린다.
- 결과가 있는 선택지는 대부분 확률 판정으로 갈린다.
- 새 사건을 넣은 뒤 `npm test` 로 참조 오류가 없는지, `npm run sim -- --silent=false` 로 실제로 등장하는지 확인합니다.
