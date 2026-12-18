# 무인도 5가지 · Android와 iOS

Capacitor 8로 기존 게임을 패키징한다. 첫 빌드는 0.1.0(1)이다. 임시 식별자 `game.islandfive.survival`과 표시 이름은 스토어 등록 전에 확정한다. 현재 상태는 양쪽 프로젝트 생성과 웹 번들 동기화까지다. Windows에서 Android SDK 경로가 없어 Gradle 빌드를 마치지 못했고 Xcode 빌드도 남아 있다.

## 공통 준비

[Capacitor 8 환경 안내](https://capacitorjs.com/docs/v8/updating/8-0)에 맞춰 Node.js 22 이상을 설치한다. 저장소 루트에서 실행한다.

```sh
npm ci
npm test
npm run mobile:sync
```

마지막 명령은 타입 검사, 앱용 Vite 빌드, 두 플랫폼 동기화, 파일 내용과 플러그인 설정 비교를 실행한다. 게임 코드나 환경 변수가 바뀌면 다시 실행한다. 웹 배포에는 기존 `npm run build`를 사용한다.

- 앱은 dist-native에 게임과 글꼴, 글꼴 라이선스를 담는다. Google Fonts 요청과 Vercel 방문 분석을 제외한다. 개발 서버 연결은 필요 없다.
- 아이콘과 시작 화면은 public/icon-512.png에서 생성했다. 원본 교체 시 `npm run mobile:icons`로 다시 만든다.
- 브라우저와 앱은 저장 공간이 분리된다. 웹 진행 기록은 자동 이전되지 않는다. 앱 삭제 전에는 기록 유실 가능성을 고려한다.
- 공개 웹 게임이 준비되면 .env.native.local에 `VITE_CHALLENGE_URL=https://example.org/game/`의 예시 주소를 실제 게임 주소로 바꿔 입력한다. 미설정 시 도전장에 섬 번호를 쓴다. 공유 대상 앱에 따라 첨부 문구가 빠질 수 있다.
- [결과 공유](https://capacitorjs.com/docs/apis/share)는 사용자 요청 시 앱 캐시에 island-card/result.png 한 장을 덮어쓴다. Android 파일 공유 범위는 이 디렉터리로 제한한다. iOS는 [Filesystem 안내](https://capacitorjs.com/docs/apis/filesystem)에 따라 PrivacyInfo.xcprivacy에 C617.1을 선언했다. 배포 전 최종 아카이브의 개인정보 보고서와 스토어 답변을 대조한다.

## 다른 PC에서 이어서 작업하기

1. 기존 PC에서 `git status --short`로 새 파일까지 확인한다. 게임 소스와 에셋, package.json과 package-lock.json, capacitor.config.json, scripts, android와 ios 프로젝트, 테스트와 문서를 함께 옮긴다. Git을 쓸 경우 커밋에 포함하지 않은 변경은 새 PC에서 받을 수 없다.
2. 새 PC에서 Node.js를 준비하고 위의 공통 명령을 실행한다. 웹 개발은 `npm run dev`로 시작한다. node_modules, dist, dist-native, Gradle 캐시, android/local.properties는 새 PC에서 다시 만든다. 필요한 로컬 환경 변수는 별도로 설정한다.
3. 같은 Android 기기에서 기존 설치본과 저장 기록을 유지하려면 같은 앱 ID와 서명 키로 업데이트해야 한다. PC마다 자동 생성된 디버그 키가 다를 수 있다. 서명 충돌 시 기존 앱을 삭제하면 진행 기록도 사라질 수 있으므로 먼저 키를 확인한다. 키와 암호는 Git에 넣지 않는다.

## Android

1. Android Studio Otter 2025.2.1 이상에서 SDK Platform 36과 빌드 도구를 설치한다. ANDROID_HOME 또는 android/local.properties의 sdk.dir에 SDK 경로를 지정한다. Gradle에는 Studio 내장 JDK를 사용한다.
2. `npm run mobile:android`로 동기화 후 Android Studio를 연다. Windows에서 디버그 APK만 만들 때는 동기화 후 루트에서 `.\android\gradlew.bat -p android :app:assembleDebug`를 실행한다. 결과는 android/app/build/outputs/apk/debug에 생긴다.
3. minSdk 24, targetSdk 36이며 앱 번들은 Chrome 108을 기준으로 빌드한다. 구형 단말은 Android System WebView 업데이트 가능 여부도 확인한다. 내부 테스트 배포에는 별도 업로드 키로 서명한 AAB를 만든다.

## iOS

1. Mac에 Xcode 26 이상을 설치하고 공통 준비를 마친다. `npm run mobile:ios`로 ios/App/App.xcodeproj를 열고 Swift Package Manager 의존성을 내려받는다.
2. App 타깃에서 Team과 Bundle Identifier를 확인한다. 게임이 쓰는 structuredClone과 동적 뷰포트 단위에 맞춰 최소 버전을 [iOS 15.4](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/)로 설정했다. 시뮬레이터와 실제 기기에서 실행한다.
3. 기기 대상으로 Product → Archive를 실행하고 Organizer에서 검증 후 TestFlight에 올린다.

## 배포 전 점검

- [ ] 식별자 변경 시 capacitor.config.json, Android namespace·applicationId·Java 패키지·리소스·테스트, Xcode의 Debug와 Release 설정을 함께 수정한다. 양쪽 빌드 번호를 올리고 서명 파일과 암호는 저장소 밖에서 관리한다.
- [ ] 비행기 모드에서 첫 실행 후 한글 글꼴과 픽셀 경계, 선내 2D와 3D, 섬 진입, 엔딩과 도감을 확인한다.
- [ ] 작은 화면과 노치 화면에서 상태 표시줄, 하단 제스처 영역, 양손·한손 조작과 회전을 확인한다.
- [ ] 선내 이동 중 잠금 및 앱 전환 후 카운트다운, 소리, 방향 입력이 멈추는지 확인한다. 복귀 후 재개하고 섬 저장 뒤 강제 종료와 업데이트를 거쳐 이어하기와 수집 기록을 검사한다.
- [ ] Android 뒤로 가기로 가장 위 창부터 닫고 첫 화면에서 최소화되는지, 진동을 끄면 두 플랫폼 모두 진동이 없는지 확인한다.
- [ ] 공유 취소 후 다시 공유한다. 다른 엔딩에서 카드가 갱신되는지, 도전장 링크나 섬 번호로 같은 섬이 열리는지 확인한다.
