# NE10O8 백그라운드 상태 푸시 설정

이 Worker는 Firebase Blaze/Cloud Functions 없이 Cloudflare Workers Free와 KV로 상태 코드 변경을 감지해 Web Push를 보냅니다. 기본 실행 주기는 1분이므로 알림이 즉시가 아니라 최대 약 1분 늦게 도착할 수 있습니다.

## 포함 범위

- 상태 코드(`neo/status/code`) 변경 시 등록된 브라우저에 푸시 전송
- 페이지/브라우저를 닫아도 서비스 워커가 알림 표시
- 구독 만료(404/410)는 자동 정리
- 첫 실행은 현재 상태를 기준값으로 저장하고 알림을 보내지 않음

**DM 푸시는 포함하지 않았습니다.** 현재 일반 계정은 Firebase Authentication 사용자 ID가 아니라 앱 내부 세션 키를 사용합니다. 이 상태에서 클라이언트가 보낸 계정 키만 믿고 DM 구독을 연결하면 다른 계정의 DM이 노출될 수 있어, 계정별 인증을 먼저 정비해야 합니다.

## Cloudflare 배포

1. Cloudflare 계정에서 Workers Free를 사용합니다. 유료 플랜으로 바꿀 필요는 없습니다.
2. 이 폴더에서 `npm install`을 실행합니다.
3. `npx wrangler login`으로 Cloudflare에 연결합니다.
4. `npx wrangler kv namespace create PUSH_KV`를 실행하고 반환된 ID를 `wrangler.toml`의 `REPLACE_WITH_KV_NAMESPACE_ID`에 넣습니다.
5. `wrangler.toml`의 `ALLOWED_ORIGIN`을 실제 NE10O8 사이트의 origin으로 바꿉니다. 경로는 넣지 않습니다. 예: `https://example.com`.
6. `node scripts/generate-vapid.mjs`로 VAPID 키를 생성합니다.
7. 다음 명령으로 키를 Worker 비밀값에 등록합니다. 각 명령 실행 후 해당 값을 붙여넣습니다.

```sh
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
```

`VAPID_SUBJECT`에는 연락 가능한 `mailto:` 주소를 넣습니다. 공개 키는 브라우저에 전달되지만, **개인 키는 절대 사이트 코드나 GitHub에 올리면 안 됩니다.**

8. `npm run deploy`로 배포합니다.
9. 배포 후 생성된 `https://....workers.dev` 주소를 복사해 홈페이지의 `PUSH_API_URL` 값에 넣고 배포합니다.

## 확인

- `GET /health`가 `{"ok":true}`를 반환하는지 확인합니다.
- 홈페이지에서 알림을 허용하면 `/vapid-public-key`를 읽고 구독을 Worker에 등록합니다.
- Cron Trigger가 첫 실행에서 기준 상태를 저장한 뒤, 이후 상태 코드 변경을 감지하면 푸시합니다.

Firebase Realtime Database에서 `neo/status` 읽기가 공개적으로 허용되어 있지 않으면 Worker가 401/403을 받습니다. 이 경우 데이터베이스 전체를 공개하거나 관리자 비밀키를 코드에 넣지 말고, 읽기 전용 인증 설계를 먼저 추가해야 합니다.

## iPhone / iPad

iOS/iPadOS에서는 지원 버전의 Safari에서 사이트를 홈 화면에 추가한 웹 앱으로 실행해야 푸시를 사용할 수 있습니다. 브라우저 탭에서 권한 요청이 실패하면 홈 화면 앱에서 다시 설정하세요.
