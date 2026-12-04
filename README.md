# 불만접수관리 (MVP)

`Ch07_불만접수사례_샘플.xlsx`(가상 고객 불만 30건)를 분석해 만든 고객 불만 접수·관리 웹 서비스입니다.
빌드 도구 없이 동작하는 정적 웹앱(HTML + ES Module)이며, 데이터는 **Firebase(Auth + Firestore)**, 배포는 **Vercel**을 사용합니다.

## 엑셀 분석 → 데이터 모델

| 엑셀 컬럼 | 필드 | 값 |
|---|---|---|
| 접수번호 | `no` (문서 ID) | `VOC-YYYYMMDD-NNN` 자동 채번 |
| 접수일 | `date` | YYYY-MM-DD |
| 채널 | `channel` | 전화 / 카카오톡 / 홈페이지 / 이메일 / 지사 폼 |
| 국가·지사 | `region` | 본사(한국) / 미국 지사 / 베트남 지사 / 일본 대리점 |
| 고객명 | `customer` | |
| 모델코드 | `modelCode` | SA-AP100, SA-AP200, SA-DH200, SA-WP300, SA-RC400, SA-HM500 (빈 값 = 고객 자유 입력) |
| 품목 입력값 | `itemInput` | 고객이 적은 그대로 |
| 증상 | `symptom` | |
| 불량 유형 | `defectType` | 작동 불량 / 누수 / 소음·진동 / 냄새 / 외관 파손 / 부품 누락 / 기타 |
| 긴급도 | `urgency` | 긴급 / 보통 / 낮음 |
| 처리 상태 | `status` | 접수 → 확인 중 → 처리 중 → 회신 완료 → 종결 (보류) |
| 담당자 | `agentId`, `agentName` | 빈 값 = 미배정 |
| (추가) | `loginType`, `source` | 로그인/비로그인, 사이트/독립링크/엑셀 이관 |

## 기능

| 화면 | 경로 | 설명 |
|---|---|---|
| 접수현황 대시보드 | `index.html#/dashboard` | KPI(전체·미처리·긴급 미처리·미배정·회신/종결), 일별 추이, 상태/채널/불량유형/담당자별 집계, 긴급 미처리 목록. **15초마다 자동 새로고침** |
| 접수 목록 | `#/list` | 검색·필터(상태/채널/긴급도/담당자/내 담당), 수정(상태·담당자 변경 포함), 삭제 |
| 접수 등록 (사이트 내) | `#/new` | 로그인 사용자 = 담당자 자동 지정 |
| 독립 등록 링크 | `#/links` | 채널별·담당자별 독립 접수 링크 생성/복사 |
| 독립 접수 화면 | `register.html?channel=카카오톡&agent=<uid>` | 메뉴 없는 별도 페이지. 채널 선택, 로그인/비로그인 선택, 담당자 선택(로그인 시 제외 → 본인 자동 지정). 파라미터로 채널·담당자 고정 가능 |
| 회원관리 (관리자) | `#/users` | 회원 추가, 이름/구분(관리자·담당자)/활성 상태 수정, 삭제, 엑셀 샘플 30건 가져오기 |

권한: **관리자** = 전체 + 회원관리, **담당자** = 대시보드·접수 목록 CRUD·등록 링크. 비로그인 사용자는 독립 접수 화면에서 *등록만* 가능.

## 바로 체험 (로컬 데모 모드)

`js/firebase-config.js`의 `apiKey`가 비어 있으면 브라우저 localStorage에 저장하는 데모 모드로 동작하며, 엑셀 30건과 데모 계정이 미리 들어 있습니다.

- 관리자 `admin@demo.com / admin1234`
- 담당자 `park@demo.com / demo1234` (박준호), `lee@demo.com / demo1234` (이서연)

ES Module이라 `file://`로는 열리지 않습니다. 아무 정적 서버로 여세요. 예) VS Code Live Server, `npx serve .`, `python -m http.server`

## Firebase 연결

> 전체 환경설정 절차·체크리스트·문제 해결은 [SETUP.md](SETUP.md) 참고

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트 생성 → **웹 앱 추가** → `firebaseConfig` 값을 `js/firebase-config.js`에 붙여넣기
2. **Authentication** → 로그인 방법 → *이메일/비밀번호* 사용 설정
3. **Firestore Database** 생성 → 규칙 탭에 `firestore.rules` 내용 붙여넣고 게시 (또는 `firebase deploy --only firestore:rules`)
4. **Authentication → 설정 → 승인된 도메인**에 Vercel 도메인(`xxx.vercel.app`) 추가
5. 사이트 첫 접속 시 **최초 관리자 생성** 화면이 나옵니다 → 관리자 생성 후 회원관리에서 담당자 추가, 필요하면 *엑셀 샘플 30건 가져오기*
   (샘플의 담당자 이름 `박준호`, `이서연`과 같은 이름의 회원이 있으면 자동 연결됩니다)

> 회원 삭제는 Firestore 프로필만 지웁니다(로그인 불가 상태). Auth 계정 자체 삭제는 Firebase 콘솔에서 하세요.

## Vercel 배포

1. [vercel.com](https://vercel.com) → *Add New Project* → GitHub `hyseo-soon/cs` 저장소 Import
2. Framework Preset: **Other**, Build Command: 비움, Output Directory: `.` (루트) → Deploy
3. 이후 `main` 브랜치에 push 하면 자동 배포됩니다.

## 파일 구조

```
index.html          관리 사이트 (해시 라우팅)
register.html       독립 접수 화면
css/style.css
js/firebase-config.js  Firebase 설정 (비우면 로컬 데모)
js/store.js         데이터 계층 (Firebase / localStorage)
js/app.js           대시보드·목록·등록·링크·회원관리
js/register.js      독립 접수 화면 로직
js/common.js        코드값(채널·상태 등)·공통 UI
js/seed.js          엑셀 30건 변환 데이터
firestore.rules     보안 규칙
```
