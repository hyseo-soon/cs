# 환경설정 가이드

불만접수관리 서비스를 실제로 운영하려면 아래 설정이 필요합니다. 위에서부터 순서대로 진행하세요.

> 설정 전에도 `js/firebase-config.js`의 `apiKey`가 비어 있으면 **로컬 데모 모드**(브라우저 localStorage)로 바로 써볼 수 있습니다.

## 체크리스트

| # | 구분 | 할 일 | 수정/확인 위치 |
|---|---|---|---|
| 1 | Git | 커밋 작성자 이름·이메일 설정 | 로컬 PC `git config` |
| 2 | Firebase | 프로젝트 생성 + 웹 앱 등록 | Firebase 콘솔 |
| 3 | Firebase | 설정값 붙여넣기 | `js/firebase-config.js` |
| 4 | Firebase | 이메일/비밀번호 로그인 사용 설정 | Authentication |
| 5 | Firebase | Firestore 데이터베이스 생성 | Firestore Database |
| 6 | Firebase | 보안 규칙 게시 | `firestore.rules` → Firestore 규칙 탭 |
| 7 | Vercel | GitHub 저장소 연결 및 배포 | Vercel 대시보드 |
| 8 | Firebase | Vercel 도메인을 승인된 도메인에 추가 | Authentication → 설정 |
| 9 | 서비스 | 최초 관리자 생성 → 담당자 추가 → 샘플 이관 | 배포된 사이트 |

---

## 1. Git 사용자 정보

현재 PC의 git 사용자 정보가 임시값(`내이름` / `내이메일@example.com`)으로 되어 있습니다. 커밋 작성자로 기록되므로 실제 값으로 바꾸세요.

```bash
git config --global user.name "홍길동"
git config --global user.email "your-github-email@example.com"
```

- 저장소: `https://github.com/hyseo-soon/cs.git` (브랜치 `main`)
- GitHub 이메일과 같아야 커밋이 계정에 연결됩니다.

## 2. Firebase 프로젝트 생성 + 웹 앱 등록

1. https://console.firebase.google.com 접속 → **프로젝트 추가**
2. 프로젝트 이름 입력 (Google 애널리틱스는 사용하지 않아도 됩니다)
3. 프로젝트 개요 화면에서 **웹 아이콘(`</>`)** 클릭 → 앱 닉네임 입력 → **앱 등록**
   - "Firebase 호스팅 설정"은 체크하지 않습니다 (배포는 Vercel 사용)
4. 화면에 나오는 `firebaseConfig` 값을 복사합니다.
   - 나중에 다시 보려면: 프로젝트 설정(톱니바퀴) → 일반 → 내 앱

## 3. 설정값 붙여넣기 — `js/firebase-config.js`

```js
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "프로젝트ID.firebaseapp.com",
  projectId: "프로젝트ID",
  storageBucket: "프로젝트ID.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef",
};
```

- `apiKey`가 채워지면 자동으로 Firebase 모드로 바뀝니다 (상단 "로컬 데모 모드" 안내가 사라짐).
- Firebase 웹 설정값은 공개되어도 되는 값입니다. 데이터 보호는 6번 보안 규칙이 담당합니다.
- 수정 후 커밋·푸시하면 Vercel이 자동 재배포합니다.

```bash
git add js/firebase-config.js
git commit -m "Firebase 설정 추가"
git push
```

## 4. Authentication — 이메일/비밀번호 로그인 켜기

1. 좌측 메뉴 **빌드 → Authentication** → **시작하기**
2. **로그인 방법** 탭 → **이메일/비밀번호** → **사용 설정** → 저장
   - "이메일 링크(비밀번호가 없는 로그인)"는 켜지 않아도 됩니다.

## 5. Firestore 데이터베이스 생성

1. 좌측 메뉴 **빌드 → Firestore Database** → **데이터베이스 만들기**
2. 위치: `asia-northeast3 (서울)` 권장 (생성 후 변경 불가)
3. 시작 모드: **프로덕션 모드**로 시작 (다음 단계에서 규칙을 덮어씁니다)

생성되는 컬렉션 (앱이 자동으로 만듭니다):

| 컬렉션 | 용도 | 읽기 권한 |
|---|---|---|
| `complaints` | 불만 접수 (문서 ID = 접수번호) | 로그인한 회원 |
| `users` | 회원 프로필 (이메일, 이름, 구분, 활성) | 본인, 관리자 |
| `agents` | 담당자 이름 목록 (독립 접수 화면용) | 누구나 |
| `counters` | 날짜별 접수번호 일련번호 | 누구나 |
| `config/bootstrap` | 최초 관리자 생성 여부 | 누구나 |

## 6. 보안 규칙 게시

**방법 A — 콘솔에서 (권장, 설치 불필요)**

1. Firestore Database → **규칙** 탭
2. 기존 내용을 모두 지우고 프로젝트의 `firestore.rules` 내용을 그대로 붙여넣기
3. **게시**

**방법 B — Firebase CLI** (Node.js 설치 필요)

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # 프로젝트 선택
firebase deploy --only firestore:rules
```

규칙 요약:
- 비로그인 사용자는 독립 접수 화면에서 **등록만** 가능 (상태 `접수`, 증상 1000자 이하 등 검증)
- 조회·수정·삭제는 활성 회원만 가능
- 회원 추가·수정·삭제는 관리자만 가능
- 최초 관리자는 `config/bootstrap`이 없을 때 한 번만 생성 가능

## 7. Vercel 배포

1. https://vercel.com 에 GitHub 계정으로 로그인
2. **Add New… → Project** → `hyseo-soon/cs` 저장소 **Import**
   - 저장소가 안 보이면 "Adjust GitHub App Permissions"에서 저장소 접근 허용
3. 빌드 설정:

   | 항목 | 값 |
   |---|---|
   | Framework Preset | **Other** |
   | Root Directory | `./` |
   | Build Command | 비움 (Override 끔) |
   | Output Directory | 비움 또는 `.` |
   | Install Command | 비움 |
   | Environment Variables | 없음 |

4. **Deploy** → 배포 주소 확인 (예: `https://cs-xxxx.vercel.app`)
5. 이후 `main` 브랜치에 push 할 때마다 자동 배포됩니다.

## 8. 승인된 도메인 추가 (안 하면 로그인 실패)

1. Firebase 콘솔 → Authentication → **설정** 탭 → **승인된 도메인**
2. **도메인 추가** → Vercel 주소 입력 (예: `cs-xxxx.vercel.app`, `https://` 없이)
3. 사용자 지정 도메인을 연결했다면 그 도메인도 추가

## 9. 서비스 초기 설정

1. 배포된 사이트 접속 → **최초 관리자 생성** 화면에서 이름·이메일·비밀번호(6자 이상) 입력
2. **회원관리 → + 회원 추가**로 담당자 계정 생성
   - 엑셀 샘플의 담당자와 이름을 맞추면(`박준호`, `이서연`) 샘플 이관 시 자동 연결됩니다.
3. (선택) 회원관리 하단 **엑셀 샘플 30건 가져오기**
4. **등록 링크** 메뉴에서 채널별·담당자별 독립 접수 링크를 복사해 각 채널/담당자에게 전달
   - 형식: `https://도메인/register.html?channel=카카오톡&agent=<담당자uid>`

---

## 로컬에서 실행하기

ES Module을 사용하므로 `index.html`을 더블클릭(`file://`)하면 동작하지 않습니다. 정적 서버로 여세요.

| 도구 | 명령 |
|---|---|
| VS Code | 확장 **Live Server** 설치 → `index.html` 우클릭 → Open with Live Server |
| Node.js | `npx serve .` |
| Python | `python -m http.server 5173` |

로컬에서 Firebase 모드로 테스트할 때 `localhost`는 기본으로 승인된 도메인에 포함되어 있습니다.

로컬 데모 모드 계정:

| 구분 | 이메일 | 비밀번호 |
|---|---|---|
| 관리자 | admin@demo.com | admin1234 |
| 담당자 | park@demo.com | demo1234 |
| 담당자 | lee@demo.com | demo1234 |

데모 데이터를 초기화하려면 브라우저 개발자도구 → Application → Local Storage에서 `cs-demo-db`, `cs-demo-session`을 삭제하세요.

## 문제 해결

| 증상 | 원인 / 조치 |
|---|---|
| 로그인 시 `auth/unauthorized-domain` | 8번: 승인된 도메인에 배포 주소 추가 |
| 로그인 시 `auth/operation-not-allowed` | 4번: 이메일/비밀번호 로그인 사용 설정 |
| `Missing or insufficient permissions` | 6번: 보안 규칙 게시 여부 확인, 계정이 회원관리에서 "활성"인지 확인 |
| "등록되지 않았거나 비활성화된 계정입니다" | Auth 계정은 있지만 `users` 프로필이 없거나 비활성 → 관리자가 회원 추가/활성화 |
| 최초 관리자 화면이 다시 안 나옴 | 정상 (한 번만 생성). 다시 하려면 Firestore에서 `config/bootstrap` 삭제 |
| 회원 삭제 후 같은 이메일로 재등록 실패 | Auth 계정이 남아 있음 → Firebase 콘솔 Authentication → 사용자에서 삭제 |
| 화면이 "불러오는 중…"에서 멈춤 | `file://`로 열었거나 `firebase-config.js` 값 오류 → 개발자도구 콘솔 확인 |
| 배포했는데 변경이 안 보임 | 브라우저 강력 새로고침(Ctrl+F5), Vercel Deployments에서 최신 배포 상태 확인 |
