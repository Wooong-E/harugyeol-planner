# 하루결

## 앱 아이콘

짙은 청록 바탕에 책갈피를 꽂은 수첩을 직접 그린 원본은 [art/harugyeol.svg](art/harugyeol.svg)입니다. Playwright Chromium이 설치된 개발 환경에서 `node art/build-icons.mjs`로 512·192·180px PNG와 48px ICO를 다시 생성할 수 있습니다. 아이콘 변경 시 manifest, HTML과 서비스 워커의 캐시 버전을 함께 갱신합니다.

React + Vite 및 Convex 기반 개인 플래너입니다. 아이디·비밀번호와 Google 로그인을 지원합니다. 두 로그인 방식의 계정과 기록은 별도로 관리됩니다.

[App Store 소개](https://apps.apple.com/kr/iphone/story/id1809697065)와 [버전 기록](https://apps.apple.com/kr/app/id1603481820)을 확인했습니다.

| 참고 앱 기능 | 하루결 |
| --- | --- |
| 달력, 할 일 목록 및 완료 | 손가락을 따라 움직이는 월간 달력, 날짜 상세에서 빠른 추가·수정·길게 눌러 순서 변경 |
| 날짜 없는 할 일 | 구현 |
| 기간 일정 | 시작일·종료일 입력 및 달력에서 두 날짜 선택 |
| 반복 일정 | 일·주·월·년 반복, 날짜별 완료·제외 |
| 색상 카테고리 | 추가, 필터 및 정렬 |
| 제목에서 시간 인식 | 한국어 오전·오후, HH:mm |
| 사진 일기 | 날짜별 텍스트와 사진, 최대 300KB |
| 테마 | 포레스트, 인디고, 다크 |
| 홈 화면 설치 | PWA manifest 및 아이콘 |
| 공유 캘린더 | 로그인 후 생성·코드 참여, 소유자가 새 초대 종료 |
| 알림 | 개인 일정 웹 푸시, 앱 내 알림 및 사전 알림 |
| OS 잠금화면 위젯, 워치, AI 카테고리, 스티커 | 미구현 |

## 실행

```powershell
npm ci
npm run dev
```

로컬 모드는 VITE_CONVEX_URL을 설정하지 않거나 빈 환경변수로 덮어써서 실행합니다. 이 모드에서는 브라우저 자체에 저장합니다. 브라우저 기록은 클라우드로 자동 이전되지 않습니다.

Windows 실행 명령은 [운영 배포](https://harugyeol-planner-three.vercel.app/)에 연결되어 있습니다. Win + R을 누르고 planner를 입력하세요. 이전 로컬 기록은 기존 브라우저와 주소 http://127.0.0.1:4381/ 에 남아 있습니다. 미리보기 종료 후 재실행하려면 `npm run preview -- --host 127.0.0.1 --port 4381 --strictPort`를 사용합니다.

## 검증

```powershell
npx playwright install chromium
npm test
npm run test:backend
npm run e2e
npm run build
npx playwright test --config playwright.pwa.config.js
```

## 달력 사용

날짜를 누르면 달력 위에 날짜별 할 일 카드가 열립니다. 할 일을 길게 눌러 카드 안에서는 순서를 바꾸고, 카드 밖에서 다른 날짜에 내려놓으면 이동하거나 복사할 수 있습니다. 메뉴 바깥을 누르면 취소됩니다. 반복 또는 여러 날에 걸친 일정은 선택한 날짜의 회차만 이동합니다.

## 휴대폰 알림

iOS·iPadOS 16.4 이상에서는 홈 화면에 추가한 뒤 아이콘으로 앱을 열어 **설정 → 알림 켜기**를 누릅니다. Web Push를 지원하는 Android 브라우저에서도 알림 권한을 허용할 수 있습니다. **테스트 알림 보내기**로 기기의 알림 설정을 확인합니다. 새 개인 일정 제목에 `20:00` 또는 `오후 8시`를 적으면 한국 시간으로 일정 시작 1시간 전과 5분 전에 제목을 숨긴 알림이 예약됩니다. 오전 8시와 오후 9시에는 해당 날짜의 미완료 개인 일정 수를 보내요. 날짜 없는 일정과 공유 일정은 모바일 푸시 예약에서 제외됩니다. 네트워크와 기기 알림 설정이 실제 표시 시간에 영향을 줄 수 있습니다.

배포 환경의 Convex에 VAPID 키를 `PUSH_PUBLIC_KEY` 및 `PUSH_PRIVATE_KEY`로 등록하고, Vercel에 공개키 `VITE_PUSH_PUBLIC_KEY`를 설정합니다. 개인키는 Convex에서만 사용합니다. `PUSH_SUBJECT`로 VAPID 연락처 URL을 지정할 수 있습니다. 일정 푸시에는 제목과 메모를 전송하지 않습니다. 일일 요약에는 남은 건수만 표시합니다.

## Google 로그인

OAuth 클라이언트에 운영 Convex의 `/oauth/google/callback` 주소를 등록합니다. Convex 배포에 `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET` 및 운영 프론트엔드 원본 `SITE_URL`을 설정합니다. Vercel의 `VITE_GOOGLE_LOGIN=true`는 버튼을 활성화합니다. OAuth 구성이 없는 로컬 브라우저 모드에는 로그인 화면이 표시되지 않습니다.

## 배포

1. Convex와 Vercel CLI 계정을 인증합니다.
2. Convex 프로젝트를 연결하고 `npx convex deploy`로 인증 컴포넌트와 앱 함수를 배포합니다. [Convex Auth v2 안내](https://docs.convex.dev/auth/convex-auth/getting-started).
3. Vercel Production에서 VITE_CONVEX_URL을 운영 Convex 주소로 설정합니다.
4. 배포된 URL에서 PC와 휴대폰 각각 같은 계정으로 로그인해 작성·완료 정보가 반영되는지 확인합니다.
5. Windows PowerShell에서 `powershell.exe -File .\register-planner.ps1 -Url https://배포주소`로 Win + R의 planner 명령을 등록합니다. 휴대폰 브라우저의 홈 화면 추가 메뉴로 설치합니다.

Convex 개발 배포와 연결한 뒤 `npx playwright test --config playwright.cloud.config.js`로 로그인과 동기화를 테스트합니다. 운영 사이트를 검증하려면 `PLANNER_TEST_URL`에 운영 주소를 지정합니다.
