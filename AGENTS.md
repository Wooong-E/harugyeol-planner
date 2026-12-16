# 하루결 개발

상위 수익 프로젝트에서 작업할 때 ../AGENTS.md가 적용되지 않았다면 읽는다. 독립 체크아웃에서는 이 파일만 사용한다.
변경 범위를 좁히고 개인정보가 없는 테스트 데이터를 쓴다. 상위 도구가 있으면 수익 루트에서 node team/run.mjs planner를 실행한다. 없으면 npm test, npm run test:backend, npm run build, npm run e2e, npx playwright test --config playwright.pwa.config.js로 검증한다. 운영 계정 변경과 배포는 승인 범위에서만 한다.
