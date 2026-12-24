# 콘텐츠 작성 가이드 (사건·물건·엔딩)

기획자가 코드를 고치지 않고 `src/content/` 의 YAML만 수정해 사건을 추가·조정할 수 있습니다.
저장하면 개발 서버가 바로 다시 읽고, 데이터 오류는 브라우저 콘솔과 `npm test`에 표시됩니다.

## 사건 카드 예시

```yaml
- id: D1                     # 고유 id (연쇄에서 참조)
  cat: D                     # A~I 기획안 분류, L 상륙, X 연쇄 전용, R 대단원, S 끄나풀·해적, V 항해, N 밤과 추위, M 먹고 사는 일, Z 새로운 장소, W 봉화와 등대, K 화산, U 위기
  title: 수평선의 연기
  text: 멀리 배 연기가 보인다. 금방 지나갈 것 같다.
  tone: good                 # good | bad | neutral (불운 보정에 쓰임)
  when: { dayMin: 10, weather: [sunny, cloudy] }   # 등장 조건 (전부 AND)
  weight: 2                  # 뽑기 가중치 (기본 1)
  repeat: 5                  # 반복형: 5일 뒤 다시 나올 수 있음. 없으면 한 판에 한 번
  choices:
    - label: 조명탄을 쏜다
      need: { has: flare }   # 조건. 물건·시설이 없으면 🔒 로 잠겨 보이고, 다른 조건이면 숨는다
      use: flare             # 고르는 순간 사용 횟수 1 소모 (조명탄은 10% 불발)
      check:                 # 확률 판정 → ok / fail (crit / fumble 은 선택)
        base: 70
        kind: luck           # physical(몸) / social(설득) / luck(운) / normal / vote(리더십·신뢰 투표) / voyage(항해의 끝)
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

- `textAlt: [문장, …]` — 반복형 사건의 다른 문장. 두 번째로 볼 때부터 차례로 쓴다 (같은 문장이 되풀이되지 않게)
- `harm: thirst | hunger | cold | illness | beast | accident | overwork | wild | water | violence` — 이 사건에서 깎인 체력의 원인. 쓰러지면 요즘 가장 크게 다친 원인이 엔딩이 된다 (탈수·굶주림·가장 추운 밤·병(중독 중이면 마지막 만찬)·섬의 원래 주인·한순간·쉬지 않은 사람·탐험 중 실종(캠프 밖에서 쓰러졌을 때만, 아니면 한순간)·물이 데려갔다·사람이 제일 무섭다). 안 적으면 E는 짐승, H·M은 병, N은 추위, B·Z는 험한 곳, C·V는 물, S는 사람, 나머지는 사고
- `omen: 문장` — **위기(U) 전용.** 그날 아침에 `🌘 조짐: …` 으로 보인다. 무엇을 준비하면 좋을지 넌지시 알려 주세요
- `priority: true` — 조건이 맞으면 그날 반드시 등장 (폭풍, 첫 회의 등). 날씨 카드처럼 자주 조건이 맞는 사건은 `repeat: 3` 처럼 간격을 두자
- `time: morning` — 행동 전에 등장 (기본은 행동 뒤 저녁)
- `trigger: true` — 무작위로 뽑히지 않고 연쇄로만 등장
- `actor: any | prefer:thief | lazy | spy | innocent` — 사건 주인공 동료 (spy 해적의 끄나풀, innocent 끄나풀이 아닌 동료). 문장에서 `{actor}` 로 이름을 쓴다. `{pet}` 은 반려동물 이름. 이름 뒤 조사는 `{actor}이(가)`, `{actor}은(는)` 처럼 적으면 받침에 맞춰 바뀐다
- `fx: [{ steal: random }]` (사건 레벨) — 원숭이처럼 무언가를 낚아채는 사건. 대상(물건 또는 자원)이 정해지고 문장의 `{stolen}` 자리에 이름이 들어간다. 되찾으면 `{ recover: 1 }`, 잃으면 `{ lose: stolen }`
- `fx` (사건 레벨) — 카드가 나타나는 순간 적용
- `scene: camp | beach | palm | jungle | cave | peak | wreck | mangrove | falls | bamboo | lighthouse` — 사건 카드 위 도트 무대의 배경. 안 적으면 `when` 의 `today` 중 오늘 실제로 한 행동의 구역 → 분류 기본값(B 탐험은 오늘 마지막으로 간 구역, C 바다·D 구조는 해변, 나머지는 캠프) 순으로 고른다. 연쇄 전용 사건처럼 장소가 문장에만 나오는 카드에 적어 주세요
- `prop: boar` — 무대에 함께 그릴 소품. castaway(쓰러진 조난자), crewman(다친 승무원), hermit(먼저 온 노인), boar, monkey, snake, bats, turtle, crabs, shark, whale, ship, pirate, plane, meteor, bottle, crate, chest, mushroom, statue, footprints, sos, volleyball, helicopter, lantern(등불), lights(수평선의 불빛), volcano(연기를 뿜는 산), pot(끓는 냄비), lamp(등잔). 배·상어는 바다가 보이는 무대(캠프·해변·난파선)에서만, 비행기·유성은 하늘이 보이는 무대에서만 나온다
- 결과에 `pick: [{ w: 2, text, fx }, …]` — 가중치 무작위 결과, `cases: [{ when: 조건, text, fx }, …]` — 조건 분기
- 대성공·대실패 결과를 따로 적지 않으면 대성공은 좋은 수치 ×1.5, 대실패는 나쁜 수치 ×1.5 + 체력 -5

## 조건 키 (`when`, `need`, `mods`, `cases.when`, `if`)

| 키 | 뜻 |
|---|---|
| `dayMin` / `dayMax` | 날짜 범위 |
| `weather: [sunny, cloudy, rain, storm, hot, fog]` | 지금 날씨 중 하나 (낮에 날씨가 바뀌면 바뀐 날씨로 본다: 안개가 걷히거나 오후 소나기) |
| `has` / `hasAny` / `lacks` | 물건 보유 (배열이면 전부 / 하나라도 / 없음) |
| `facility` / `facilityAny` / `noFacility` | 시설 |
| `zone` / `noZone` | 발견한 구역 (beach, palm, jungle, cave, peak, wreck, mangrove, falls, bamboo, lighthouse) |
| `today: [explore:cave, gather:palm, at:beach, fish, signal, rest, dig, cook, cook:ramen]` | 오늘 한 행동. `explore:구역` = 그 구역에서 '둘러보기' 또는 '길 내기' 성공, `gather:구역` = 그 구역의 일거리(조개잡기·코코넛·나무 베기…), `at:구역` = 그 구역에 들렀다. **저녁 사건에 `today`를 적으면 낮에 그 일을 한 직후 그 자리에서 '현장 사건'으로도 나올 수 있다** (하루 최대 2장, 무대는 그 장소) |
| `people` / `peopleMax` | 전체 인원(주인공 포함) |
| `pet: dog / cat / any`, `noPet` | 반려동물 |
| `status` / `noStatus` | 상태이상 (injury, heatstroke, poisoning, infection, depression, cold 감기, hypothermia 저체온) |
| `warmMax` / `warmMin` / `wetMin` | 주인공의 체온, 옷이 젖은 정도 (0~100) |
| `bed: cave` / `nightMax: 44` / `fire: true` | 오늘 밤 잠자리(camp, cave, wreck, lighthouse) / 오늘 밤 온기가 이 값 이하 / 지금 불을 피울 수 있는가. 저녁·밤 사건에 쓴다 |
| `season: rainy` | 계절 (mild 맑은 철, rainy 장마, dry 무더위, storm 태풍철) |
| `dish: ramen` / `dishesMin: 6` | 해 본 요리 / 해 본 가짓수 |
| `mat: { resin: 1 }` | 섬 재료 최소 |
| `hpMax` `hpMin` `mentalMax` `mentalMin` | 주인공 게이지 |
| `res: { food: 3 }` / `resMax: { food: 2 }` | 자원 최소·최대 |
| `flag` / `noFlag` / `flagMin: { monkeyDeal: 2 }` | 판 안의 표시 |
| `timer` / `noTimer` | 기한 있는 표시 (예: 상어 출몰) |
| `rule` / `noRule` / `rulesMin` / `rulesMax` | 공동체 규칙 |
| `trait` / `actorTrait` | 동료 성향 (diligent, lazy, thief, liar) |
| `drifted`, `stage`, `path`, `job` | 표류 시작, 거점 단계, 갈림길, 직업 |
| `arc` / `noArc` / `arcLeft: { heli: 2 }` | 진행 중인 국면 / 국면의 남은 날이 이 값 이하 |
| `prep: heli.fire` / `prepMin: { raid: 3 }` | 마친 준비 / 마친 준비 개수 |
| `leadershipMin` / `leadershipMax` / `leader: me / other` | 리더십, 무리의 리더 |
| `trustMin` / `actorTrustMin` | 동료들의 평균 신뢰 / 사건 주인공의 신뢰 |
| `spy: hidden / known / exposed / turned / none`, `actorSpy` | 일행 속 끄나풀의 상태 (숨음 / 나만 앎 / 모두 앎 / 돌아섬 / 없음) |
| `voyage`, `hullMax` | 항해 중인가, 남은 선체 최대 |
| `flagMin: { spyAge: 9 }`, `flag: leftBehind`, `flagMin: { seaLeg: 3 }` | 끄나풀이 합류한 지 며칠째인가, 두고 온 동료가 있는가, 항해 며칠째인가 (계산되는 표시) |
| `flagMin: { slept_cave: 5 }`, `flagMin: { beaconSeen: 45 }`, `flag: laneKnown / birdWay / currentKnown / lightOn` | 동굴에서 보낸 밤 수, 봉화의 '발견', 알아낸 항로(뱃길 / 이웃 섬 / 해류), 켜진 등대 |
| `chance: 0.3` | 무작위 관문 |
| `any: [조건, …]`, `not: 조건` | 또는 / 아님 |

## 효과 키 (`fx`)

| 효과 | 예 |
|---|---|
| 자원 | `{ res: { food: 2, water: -1 } }` (water, food, ramen, rice, wood, materials, gold) |
| 주인공 게이지 | `{ hp: -5 }` `{ mental: 10 }` `{ hunger: 10 }` `{ thirst: 10 }` |
| 체온·젖음·잠자리 | `{ warm: 12 }` `{ allWarm: 10 }` `{ wet: 40 }` `{ bedAt: cave }` (오늘 밤은 여기서 잔다) |
| 모두 / 동료 | `{ allHp: 5 }` `{ allMental: 10 }` `{ compMental: -5 }` `{ trust: -8 }` |
| 상태이상 | `{ status: injury }` `{ cure: injury }` |
| 독사에 물림 | `{ bite: snake }` — 어느 사건이든 이것 하나만 쓴다: 체력 -4(BALANCE.snakeBite, 짐승에게 다친 것으로 셈) + 부상. 뱀 사건에 `hp`·`status`를 따로 적지 않는다 |
| 물건 | `{ gain: rope }` `{ gain: random }` `{ gain: wreck }` `{ gain: lost }` `{ lose: random }` `{ use: flare }` · 낚아채기 `{ steal: random }` `{ recover: 1 }` `{ lose: stolen }` |
| 섬 재료 | `{ mat: herb, count: 2 }` (fiber, vine, stone, shell, scrap, herb, bamboo, clay, resin, hide). `count` 가 음수면 쓴다 |
| 연쇄 | `{ chain: D2, delay: 0 }` (0 = 오늘 바로, `[3, 6]` = 3~6일 뒤 무작위) |
| 표시 | `{ flag: oldMap }` `{ flag: boat, value: 2 }` `{ inc: monkeyDeal }` `{ unflag: sos }` `{ timer: shark, days: 3 }` |
| 동료 | `{ join: generic }` (generic, crew, cook, expert, hermit), `{ join: generic, count: 2 }`, `{ leave: actor }`, `{ reveal: actor }` |
| 공동체 | `{ rule: ration }` |
| 섬·거점 | `{ discoverZone: all }` `{ facility: shelter }` `{ breakFacility: random }` `{ spring: safe }` |
| 반려동물 | `{ pet: lose / return / die }` |
| 운 | `{ curse: 7 }` (불운) `{ blessing: 3 }` (대실패 없음) `{ moment: 엔딩에 남길 한 줄 }` |
| 시간 | `{ actions: -1 }` (오늘 출발이 2시간 30분 늦어진다, 아침 사건용 / `+1`이면 해가 져도 2시간 더 움직인다) `{ skipActions: 1 }` (내일 아침 3시간을 잃는다) |
| 날씨·엔딩 | `{ weatherNext: storm }` `{ ending: pirate }` (`rescue` 는 상황에 맞는 구조 엔딩으로 자동 선택) |
| 도감 | `{ found: pot }` — 물건의 **숨은 용도**를 발견했다고 기록 (다음 판 배에서 힌트) |
| 국면 | `{ arc: heli, days: 3 }` (연다) `{ arcDelay: heli, by: 2 }` (미룬다) `{ endArc: raid }` (닫는다) `{ prepare: ship.fire }` (준비 하나를 마친 것으로) `{ undo: voyage.trial }` (준비 하나를 다시 해야 한다) `{ sabotage: true }` (준비 하나가 망가진다) |
| 무리 | `{ leadership: 5 }` `{ actorTrust: -8 }` `{ leader: me / other / vote / lottery }` `{ expel: actor }` `{ leave: actor, how: dead / expelled / stayed / taken / held }` |
| 끄나풀 | `{ suspect: actor, by: 1 }` (의심. 2가 되면 S5) `{ spy: exposed }` `{ spy: turned }` `{ spy: flee, days: 2 }` (달아나 해적을 부른다) |
| 도망 | `{ flee: alone / trusted / all }` `{ rescueLeft: true }` `{ loseLeft: true }` |
| 항해 | `{ voyage: start / chased }` `{ dist: 8 }` `{ hull: -10 }` `{ seaReturn: true }` (떠난 섬으로 되돌아온다: 배와 물자 절반을 잃는다) |
| 봉화·배 | `{ beacon: 8 }` (발견이 쌓인다. 30·65·100에서 W1·W2·W3) `{ shipKind: 1 }` (1 고깃배 2 화물선 3 유람선 4 연구선, `random`) |
| 갈림길 | `{ path: escape / settle / none }` |
| 고비 | `{ revive: 22 }` `{ die: true }` |
| 조건부 | `{ if: { has: pot }, fx: [ … ], else: [ … ] }` |

## 국면 (`arcs.yaml`) — 결말을 쌓아 올리는 법

- **결말(`ending`)을 바로 주지 않는다.** 구조·탈출·정착의 실마리는 `{ arc: …, days: n }` 로 국면을 열고, 엔딩은 국면의 `final` 사건(또는 그 뒤의 연쇄)에서만 준다. 테스트가 검사한다 (`tests/finale.test.ts`).
- 준비(`prep`)는 4~6개. 장소를 흩어 놓아 며칠 안에 다 할 수는 없게 하고, `final` 사건의 판정 `mods` 에 `{ prep: 국면.준비, add: n }` 로 반드시 반영한다. 보상이 준비 자체에 있으면(`fx`) 판정에 없어도 된다.
- 기다리는 동안의 사건(R2 돌아가면 제일 먼저, R4 섬에서의 마지막 밤)은 `arcLeft` 로 건다. 실패하면 바로 닫지 말고 `arcDelay` 로 한 번은 더 기회를 준다.
- `epilogue` 한 줄은 에필로그 첫 장에 나온다.

- 대단원(R)·끄나풀과 해적(S)·항해(V)·화산(K) 사건의 체력 피해는 난이도의 `eventHarm` 을 `climaxHarm`(50%)만큼만 받는다. 막바지에만 나오므로 처음부터 막바지를 보고 수치를 적는다.

## 선택지가 화면에 보이는 방식

- `need` 가 **물건·시설·반려동물·리더십·국면 준비** 때문에만 안 맞으면 선택지가 지워지지 않고 `🔒 항생제가 있다면…`, `🔒 리더십 25가 있다면…`, `🔒 ‘빛 신호 연습’ 준비를 해 두었다면…` 처럼 잠긴 채 맨 아래에 보인다. 다음 판에 무엇을 챙길지 알려 주는 장치다.
- `need` 의 `res`(자원)가 모자라거나 `cost` 를 낼 수 없으면 선택지는 보이되 눌리지 않는다 (`식량 1 필요`).
- 그 밖의 조건(사람 수, 표시, 규칙, 날짜 …)이 안 맞으면 예전처럼 숨는다.
- 결과와 상관없이 확실히 드는 시간 대가(`out` 의 `actions: -1`, 또는 `ok`·`fail` 양쪽에 같은 `actions`/`skipActions`)는 `⏳ 오늘 2시간 30분 소모`, `⏳ 내일 아침 6시간 잃음` 태그로 자동 표시된다. 라벨에 이미 '(오늘 …)'·'(내일 …)'이라고 적었으면 태그는 생략된다.

## 위기 사건 (U)

`U-crisis.yaml` 의 카드는 무작위로 뽑히지 않는다. 아침마다 난이도·날짜에 따른 확률(`crisisChance`, 위기 사이 최소 간격 `crisisGap`)로 하나가 예정되고, 조짐이 뜬 그날 저녁 벌어진다. 사건 예산과 따로 세므로 구조·발견 사건을 밀어내지 않는다. 결말 사건(R·S·V·K)이 오는 날과 바다 위에서는 쉰다.

- 저녁이 되면 `when` 을 다시 본다 (날씨·자원 조건은 빼고). 캠프를 비우거나(`bed: camp`) 밤을 데워 두면(`nightMax`) 조짐만 남기고 지나간다. 이것도 준비의 한 가지다.
- 선택지에는 **준비한 사람의 길**(물건·시설·불·땔감·물)과 **맨손의 길**(`need` 도 `cost` 도 없음)이 하나씩은 있어야 한다 (테스트가 검사한다).
- 판정 없이 확실히 잃는 것(`out` 의 자원·멘탈·체력·물건·시설)은 선택지에 붉은 태그(`🍖 식량 -3`)로 자동 표시된다. 가진 만큼만 적힌다.
- `hp` 는 첫날 기준으로 적는다. 날이 갈수록 `eventHarm` 배로 커지되, 위기는 그 증가분의 `crisisHarm` 만큼만 받는다.
- 한 원인에 몰리지 않게 `harm` 을 고르게 나눠 주세요.

## 구조 사건과 수색 단서

`D-rescue.yaml` 의 구조 사건은 성공해도 바로 끝나지 않는다. `rescueLead`(수색 단서)가 3개 이상이거나, 2개에 신호탑·켜진 등대·25일째 이후가 겹쳐야 구조선·헬기를 기다리는 **국면이 열리고**, 아니면 단서가 하나 쌓인다. 신호탑을 짓는 것만으로는 아무도 오지 않는다. 새 구조 사건을 만들 때도 `D-rescue.yaml` 의 READY 조건과 `{ fx: [{ inc: rescueLead }] }` 모양을 따라 주세요.

## 체크리스트 (기획안 '다양성 기준')

- 물건마다 쓰임이 둘 이상이고, 전용 사건이 하나 이상 있다 → `found:` 로 숨은 용도를 발견하게 해 주세요.
- 사건마다 선택지가 2~4개이고, 그중 하나 이상은 특정 물건·상태·규칙이 있어야 열린다.
- 결과가 있는 선택지는 대부분 확률 판정으로 갈린다.
- 새 사건을 넣은 뒤 `npm test` 로 참조 오류가 없는지, `npm run sim -- --silent=false` 로 실제로 등장하는지 확인합니다.

## 손수 만들기 (`crafting.yaml`)

- `mats`: 섬 재료(섬유·덩굴·돌·조개껍데기·쇳조각·약초). 장소의 일거리·둘러보기·모래 파기를 하면 덤으로 챙긴다. 어느 일에서 무엇이 얼마나 나오는지는 `src/survival/craft.ts` 의 `GATHER` 표에 있다.
- `recipes`: `mix` 에 재료 2~3개 (`wood` = 땔감). 두 레시피가 같은 재료 묶음을 쓰면 검증 오류가 난다.
- `hint` 는 플레이어에게 그대로 보이는 실마리다. **재료 이름을 쓰지 말고** 어디서 나는지·어떤 성질인지로 돌려 말한다 (테스트가 검사한다). 재료 개수가 중요하면 "넉넉히", "두 가지면 된다"처럼 귀띔한다.
- 레시피나 시설을 새로 넣으면 캠프에 놓일 자리와 도트 그림도 `src/island/campArt.ts` 에 더한다 (`npm test` 가 빠진 것을 알려 준다).
- 작업대에서 틀리면 가장 닮은 레시피의 물건 이름과 "하나 모자라다 / 하나 빼야 한다 / 하나 바꾸면 된다" 같은 느낌을 알려 주고, **맞게 넣은 재료는 설계도에서 물음표가 풀린다**(두 개 이상 맞은 설계도는 모두, 만들려고 고른 것은 하나만 맞아도). 밝혀진 재료는 다음 판에도 남는다. 생존 백과사전이나 전문가·은둔자 동료가 있으면 레시피마다 첫 재료 하나가 보인다.
- 한 번 성공한 레시피는 도감에 남아 다음 판부터 재료가 다 보인다.
- `wear`: 손수 만든 도구가 밤마다 망가질 확률. 재료를 꾸준히 쓰게 만드는 장치라, 너무 높으면 귀찮고 0이면 재료가 쌓이기만 한다 (지금 0.02~0.06 → 평균 17~50일).
- 재료 수급: 재료를 노리는 일(마른 잎 줍기·덩굴 모으기·동굴 뒤지기·잔해 뜯기)은 75~90%로 넉넉히, 다른 일을 하다 덤으로 줍는 건 20~50%. 50% 이상인 재료는 선택지 설명에 "○○도 챙긴다"로 표시된다.

## 요리 (`cooking.yaml`)

- `cost` 는 **한 사람 몫**이라 일행 수만큼 든다. `mats`·`use` 는 한 번에. 땔감 1은 자동으로 붙는다(화덕·버너면 안 든다).
- `pot: true` 는 냄비나 질그릇이 있어야 한다. 냄비가 없는 판도 먹고살 수 있게 구이·찜류를 남겨 둔다.
- `warmth` 가 15 이상인 요리를 16:30 이후에 먹으면 그날 밤 온기가 +6 된다. `cureCold` 는 감기가 떨어질 확률, `soothe` 는 식중독이 하루 빨리 낫는다.
- `solo: true` 면 동료가 있을 때 '몰래 혼자' 선택지가 생긴다 (들키면 신뢰를 잃고 M7 이 온다).
- `need` 로 메뉴를 숨길 수 있다 (아픈 날의 흰죽, 요리사의 코코넛 죽).

## 추위와 잠자리 (`src/survival/climate.ts`)

- 밤의 온기 = 밤공기(날씨·계절·난이도) + 잠자리 + 불 + 이불·옷(`items.yaml` 의 `warm`, 가장 따뜻한 것 하나는 온전히 나머지는 절반) + 곁의 사람 − 젖은 옷. 62 이상 포근 / 45 이상 견딜 만 / 31 이상 쌀쌀 / 17 이상 추움 / 그 아래 얼어붙음.
- 새 물건에 `warm` 을 줄 때는 담요 10, 침낭 14, 풀 이불 8 을 기준으로 한다. 25 를 넘기면 집을 지을 이유가 없어진다.
- 캠프 밖 잠자리는 `WILD_BEDS` 에 있다. 새로 넣으면 `lines.yaml` 의 `bed.<장소>`(자리를 펼 때)와 `night.bed_<장소>`(밤 일지)도 적는다.
