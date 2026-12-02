# 스터디 플래너

학습의 **계획 → 실행 → 기록 → 회고**를 한 화면 흐름으로 잇는 웹 기반 올인원 학습 플래너입니다.
일정 앱, 타이머 앱, 시간표 이미지, 알람 앱에 흩어진 학습 도구를 하나의 데이터 모델로 묶었습니다.

배포 주소: https://mooner-1120.github.io/schedule/

## 실행

```bash
npm install
npm run dev      # 개발 서버
npm test         # 동기화 로직 테스트
npm run build    # 프로덕션 빌드 (dist/)
```

`.env.local`에 아래 두 값을 넣으면 로그인·동기화가 켜집니다. 없으면 이 기기에만 저장하는 모드로 동작합니다.

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

## 배포

### 1. 웹앱 (GitHub Pages)

`main`에 푸시하면 `.github/workflows/deploy.yml`이 테스트·빌드 후 GitHub Pages에 올립니다.
처음 한 번만 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿔 주세요.

### 2. 로그인·동기화·이메일 알림 (Supabase + Resend)

1. [Supabase](https://supabase.com)에서 새 프로젝트를 만든다. (리전은 Northeast Asia (Seoul) 권장)
2. [Resend](https://resend.com)에서 API 키를 만든다. 도메인을 인증하기 전에는 `onboarding@resend.dev`로 **Resend 가입 이메일에게만** 보낼 수 있다.
3. GitHub 저장소 **Settings → Secrets and variables → Actions**에 추가:

   | 종류 | 이름 | 값 |
   |---|---|---|
   | Variable | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | Variable | `SUPABASE_ANON_KEY` | Project Settings → API Keys의 anon(public) 키 |
   | Variable | `SUPABASE_PROJECT_REF` | `<project-ref>` |
   | Variable | `EMAIL_FROM` | 예: `스터디 플래너 <onboarding@resend.dev>` |
   | Secret | `SUPABASE_ACCESS_TOKEN` | supabase.com/dashboard/account/tokens 에서 발급 |
   | Secret | `SUPABASE_DB_PASSWORD` | 프로젝트 생성 시 정한 DB 비밀번호 |
   | Secret | `RESEND_API_KEY` | Resend API 키 |
   | Secret | `CRON_SECRET` | 아무 긴 임의 문자열 |

4. **Actions** 탭에서 `Deploy Supabase` 워크플로를 실행(Run workflow)한다 → DB 테이블·5분 주기 크론·이메일 함수가 배포된다. 이어서 `Deploy to GitHub Pages`도 다시 실행해 앱에 서버 주소를 넣는다.
5. Supabase **SQL Editor**에서 한 번 실행 (크론이 함수를 부를 주소와 비밀값):

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<CRON_SECRET과 같은 값>', 'cron_secret');
   ```

6. Supabase **Authentication → URL Configuration**: Site URL과 Redirect URLs에 `https://mooner-1120.github.io/schedule/` 추가.
7. **Authentication → Emails → Magic Link** 템플릿 본문에 `{{ .Token }}`을 넣으면 메일에 6자리 코드도 표시된다 (PWA·다른 브라우저에서 로그인할 때 필요).
8. (권장) **Authentication → Emails → SMTP Settings**에 Resend SMTP를 넣는다. Supabase 기본 메일은 시간당 발송 수가 매우 적다.

### 이메일 알림 동작

- 할 일의 알림(시작 N분 전 / 마감일 9시 기준)에서 **이메일로도 받기**를 켜면, 앱이 닫혀 있어도 서버가 메일을 보낸다.
- `pg_cron`이 5분마다 `send-reminders` 함수를 부르고, 함수는 최근 20분 안에 울릴 때가 된 알림을 사용자 시간대 기준으로 계산해 Resend로 보낸다. `email_log`로 중복 발송을 막는다.
- 계산 규칙은 `supabase/functions/_shared/emailAlerts.ts` (테스트: `deno test supabase/functions/_shared/`).

## 화면 구성

홈(오늘) 하나에서 5개 기능 화면으로 갈라지고, 진행 중인 타이머는 모든 화면 하단의 미니 타이머 바에 따라옵니다.
데스크톱은 좌측 사이드바, 모바일은 하단 탭으로 같은 구조를 보여 줍니다.

| 화면 | 기능 |
|---|---|
| 오늘 | 오늘 할 일(예상 시간 합계, 항목별 시작 버튼), 진행 중 타이머, 오늘 시간표와 빈 시간, D-day·마감 3건, 한 줄 회고 |
| 스케줄러 | 일간·주간·월간 뷰, 할 일을 드래그해 빈 시간에 배정, 시험 D-day, 반복 할 일 |
| 타이머 | 포모도로·스톱워치·카운트다운, 할 일/과목 연결 기록, 집중 모드(전체 화면), 백색소음 |
| 시간표 | 주간 수업·고정 일정 블록 편집, 색상, 인쇄·PDF |
| 알림 | 다가오는 알림 목록, 수업 전 자동 알림, 반복 알림(기상·복습), 권한 안내 |
| 통계·회고 | 일간 요약, 주간 리포트(계획 대비 실행률, 과목별 목표, 지난주 대비), 세션 기록, 연속 학습일 |
| 설정 | 과목·주간 목표, 타이머 길이, 테마(라이트/다크), JSON 백업·복원, CSV 내보내기 |

## 설계 원칙 (기획서 5장)

- **타이머는 시작 시각 기준 계산**: 1초마다 더하지 않고 `startedAt`과 현재 시각의 차이로 계산합니다. 백그라운드 탭이 늦춰지거나 앱을 닫았다 다시 열어도, 세션은 목표 종료 시각으로 정확히 기록됩니다.
- **모든 공부 시간은 타이머 세션 하나로 기록**되고, 통계는 세션만 집계합니다.
- **알림은 독립 기능이 아니라 결과**: 할 일·일정·시간표·반복 설정에서 `alertsBetween()` 하나가 울릴 알림을 계산하고, 알림 엔진과 알림 목록이 같은 결과를 씁니다.
- **시간표 블록은 스케줄러에서 "이미 찬 시간"**으로 보이고, 빈 시간에만 할 일을 배정합니다.
- 세션 시각은 UTC ISO로 저장하고 사용자 시간대로 표시합니다.

## 기술 스택

- React 19 + TypeScript + Vite
- Zustand (데이터 스토어 / 타이머 스토어 분리, `localStorage` 영속화)
- Supabase (이메일 OTP 로그인, PostgreSQL + RLS, Edge Function, pg_cron) + Resend (이메일)
- PWA: manifest + 서비스 워커(앱 셸 오프라인 캐시)
- 디자인: `DESIGN-apple.md` 토큰 (단일 액션 블루 `#0066cc`, 파치먼트 `#f5f5f7`, 필 버튼, 헤어라인 카드)

```
src/
  types.ts           데이터 모델 (Subject, Task, PlannerEvent, Session, Reminder, Reflection, Settings)
  store/data.ts      영속 데이터 스토어 + 파생 계산
  store/timer.ts     시작 시각 기반 타이머 상태기계
  lib/alerts.ts      알림 계산
  lib/stats.ts       세션 집계
  hooks/engine.ts    타이머·알림 엔진, 해시 라우터, 테마
  pages/             오늘·스케줄러·타이머·시간표·알림·통계·설정
```

## 동기화 구조

- 로그인 없이도 전부 동작하고, 로그인하면 이 기기 데이터가 계정에 합쳐진다.
- 서버 `items` 테이블에 엔티티를 JSON 한 행씩 저장한다. 클라이언트 수정 시각(`updated_at`)으로 "마지막 수정 우선", 서버 수신 시각(`server_at`)으로 증분 pull.
- 변경 1.5초 뒤, 1분마다, 탭 복귀·온라인 복귀 시 push → pull. 오프라인 중 변경은 연결되면 올라간다.
- 순수 로직은 `src/lib/syncCore.ts`, 네트워크는 `src/lib/sync.ts`.

## 현재 범위와 다음 단계

- **앱이 닫힌 상태의 브라우저 푸시**: 이메일 알림은 서버에서 가지만, 브라우저 푸시(Web Push)는 아직 앱이 열려 있을 때만 울립니다. iOS는 홈 화면에 추가한 PWA에서만 웹 푸시가 동작합니다.
- v2: 스터디 그룹, 구글 캘린더 연동, 시험일 기반 자동 계획 분배, 간격 반복 복습.
