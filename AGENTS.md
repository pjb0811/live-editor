# Live Editor — Project Overview

React 19 + TypeScript 기반의 인터랙티브 UI 에디터 라이브러리입니다.
Canvas의 DnD 편집 결과를 Babel AST 변환으로 소스 코드에 역으로 반영하고, 호스트에서 실행한 결과를 iframe 또는 Shadow DOM에 렌더링합니다. iframe은 DOM/CSS 격리용이며 JavaScript 실행의 보안 경계가 아닙니다.

데이터 흐름, commit 단계, `Live.Dnd` 내부, AST 계층, 용어집은 [ARCHITECTURE.ko.md](ARCHITECTURE.ko.md)(영어: [ARCHITECTURE.md](ARCHITECTURE.md))에 있습니다. 구조를 바꾸면 두 문서와 문서 사이트의 [How It Works](website/docs/how-it-works.mdx)를 함께 고칩니다.

---

## 디렉토리 구조

```text
live-editor/
├─ .github/
│  ├─ scripts/              # changeset/릴리즈 노트 자동화 스크립트 (*.mjs)
│  └─ workflows/            # CI, changeset-draft, version, publish, release
├─ .claude/
│  └─ skills/               # 이 저장소 전용 스킬(ast, binding-field, ui-messages, verify, version-management)과 vendored Vercel 스킬 (아래 "공유 스킬" 참고)
├─ src/
│  ├─ components/
│  │  ├─ chrome/            # 에디터 UI의 기본 마크업 컴포넌트(배럴 없이 파일을 직접 import): button(variant·tone·size), split-panes(데스크톱 3칸 리사이즈 레이아웃), drawer(모바일 `<dialog>` 시트), toast(편집 에러 토스트, DOM 직접 생성). 각각 CSS Module을 둠
│  │  ├─ context/           # 전역 상태 (PreviewContext, ErrorContext, MessagesContext — UI 문구 `messages`)
│  │  ├─ dnd/               # DnD 시스템 (Canvas + Panel + Palette)
│  │  │  ├─ dnd.tsx, index.ts # Live.Dnd 컴포넌트(조립만, 연결은 state/use-dnd-engine)와 공개 export
│  │  │  ├─ types.ts        # DndPanel·DndPalette·Props 공개 타입 (dnd.tsx와 분리)
│  │  │  ├─ layout.tsx      # Palette/Canvas/Panel/Layout 합성 컴포넌트
│  │  │  ├─ layout-context.ts # 영역 context와 커스텀 레이아웃·팔레트·패널·picker 훅(useDndInspector 포함)
│  │  │  ├─ edit-options.ts, panel-binding.ts, inspector.ts # 편집 에러·패널 바인딩·요소 picker (여러 영역 공용)
│  │  │  ├─ canvas/         # 캔버스: canvas-content(캔버스 마크업), droppable, sortable(+section-handlers 컨텍스트), overlay, renderer(섹션 컴파일·렌더), section-fallback, section-toolbar(`renderSectionToolbar` 타입과 슬롯), inspector-highlight, canvas-notice(빈 캔버스 안내)
│  │  │  ├─ palette/        # 팔레트: draggable, palette-drag(드래그 데이터), palette-search(이름 검색 필터)
│  │  │  ├─ state/          # 상태 훅: use-dnd-engine(Live.Dnd의 연결 전부), region-apis(영역이 읽는 데이터 객체를 만드는 순수 함수), use-section-document(섹션 문서 상태와 commit, 편집 자체는 ast/document/commands), use-section-actions(모든 입구가 부르는 섹션 동작 한 벌), use-dnd-keyboard(키보드와 캔버스 포커스, canvasActions), use-inspector-state, use-delete-flow, use-section-editing(패널 편집 commit), edit-errors(편집 에러 보고)
│  │  │  └─ panel/          # 프로퍼티 편집 패널: 루트에 panel·field(입력 상태와 `renderField`)·field-controls(`FieldKind`별 컨트롤 표, #827)·object-field(객체 값, 키마다 Field를 다시 그림)·element-fields(요소 카드, element-selection)·binding-meta(선택형 `metaPanelLayout`과 `isBindingVisible`. 내장 패널은 `panelLayout`으로 받을 때만 `meta`를 씀)·row-controls, 기능 하위 폴더 items/(Items 편집기와 use-dnd-items, 동작별 순수 전이 item-transitions, 공개 타입은 types.ts 등), children/(Children 편집기, use-dnd-children), fields/(종류별 말단 컨트롤 readonly·text·number·select·boolean·date-time·typed-text·rich-text·source·function·color·image, labeled-field, field-kind, field-ids, use-field-state(값·검증·id 공용 훅), field-error, color-field, control-class, jsx-editor-field), selection/(행 선택 체크박스·전체 선택·bulk bar, use-structural-selection)
│  │  ├─ editor/            # CodeMirror 코드 에디터 (core.tsx, use-format-code.ts)
│  │  ├─ error/             # 에러 처리 (boundary.tsx, guard.tsx, runtime.tsx)
│  │  ├─ frame/            # 미리보기 컨테이너: 루트에 frame.tsx, shadow.tsx, style-sync.ts(shadow와 iframe 공용), viewport-units.ts(iframe과 자동 높이 공용), 기능 하위 폴더 iframe/(iframe.tsx, use-iframe-document, inject-assets, use-host-style-sync), auto-height/(auto-height, use-auto-height, measure, animations)
│  │  ├─ preview/           # 컴파일 + 렌더링 (client.tsx, use-compiled-module.ts, stable-component.ts, use-dynamic-tailwind.ts)
│  │  └─ ui-kit/            # 선택형 `@jbpark/live-editor/ui-kit` 진입점: uiKitFields(renderField로 rich text·select·checkbox·date·time·color를 ui-kit 컨트롤로), uiKitModules(`ui-kit`·`ui-kit/utils` 모듈), uiKitPaletteSections(ui-kit판 기본 팔레트), createUiKitDocument(ui-kit import가 있는 새 문서), style.css(빌드 때 `dist/ui-kit/style.css`로 묶는 ui-kit 스타일시트, `ui-kit` 레이어), ui-kit-field, color-picker-field, date-value
│  ├─ pages/
│  │  ├─ index.tsx          # 로컬 개발 앱 셸 (해시로 페이지 전환, 다크 모드 토글)
│  │  ├─ playground/        # playground.tsx(+diff-modal): 코드 에디터·DnD 토글, undo/redo, 저장
│  │  ├─ custom-panel.tsx   # 커스텀 Palette/Panel/Layout (docs 데모 재사용)
│  │  ├─ panel-meta.tsx     # meta 키(tab/group/description/hint/visible)를 읽는 패널 (docs 데모 재사용)
│  │  ├─ inspector.tsx      # 요소 선택, renderField, onEditError, onBeforeDelete
│  │  ├─ fallback.tsx       # renderSectionFallback, shouldForceSectionFallback
│  │  ├─ preview-modes.tsx  # iframe/shadow/in place 비교, syncStyle·테마 동기화
│  │  ├─ overlays/          # overlays.tsx(+document): 섹션의 ui-kit Modal·Drawer를 container로 미리보기 안에 띄우기 (iframe/shadow)
│  │  └─ shared/            # 페이지 공용 예제 섹션, 프레임 설정
│  ├─ utils/
│  │  ├─ index.ts           # 공개 `./utils` 배럴 (재수출만, 라이브러리 내부는 아래 모듈에서 import)
│  │  ├─ compile.ts         # compile(), transpile(), clearCompilationCache() — Babel 트랜스파일 + LRU 캐시
│  │  ├─ run-module.ts      # runModule() — 트랜스파일된 코드 실행 (Babel 없음, `./runtime` 진입점)
│  │  ├─ cn.ts              # cn() (clsx + tailwind-merge)
│  │  ├─ scripts.ts         # 외부 스크립트 blob 캐시와 preloadScripts()
│  │  ├─ sections.ts        # 섹션 문서 헬퍼 (extractSections, replaceSections, createDocument, checkDocument)
│  │  ├─ log.ts             # 라이브러리 로그 통로 log() — `[live-editor]` 접두사. 다른 곳에서 console 직접 호출은 no-console이 막음 (#840)
│  │  ├─ editor-caches.ts   # 페이지 전역 캐시 등록과 clearEditorCaches()
│  │  ├─ detect-typescript.ts # 코드가 TypeScript인지 판별
│  │  ├─ cache.ts           # 바운디드 LRU 캐시
│  │  ├─ selection.ts       # 다중 선택 헬퍼
│  │  ├─ ast/               # Babel AST 조작 유틸. 역할별 폴더, 하위 폴더에는 배럴 없음 (index.ts는 공개 재수출 배럴)
│  │  │  ├─ types.ts, helpers.ts, jsx-name.ts, patch.ts, traverse.ts # 공용: 타입, wrap/unwrap/generateCode, 태그 이름, 소스 구간 편집(applyEdits), Babel traverse
│  │  │  ├─ document/       # 문서 단위: parse(파싱·캐시·컨테이너·섹션 탐색), sections(getSections, fillSectionIds), replace(섹션 교체·이동 짝짓기), preview(섹션 미리보기와 캐시), settings(문서 설정 객체 읽기·쓰기), commands(섹션 추가·삭제·복사·이동 등 문서 → 문서 함수)
│  │  │  ├─ read/           # 읽기: extract(raw JSX → DataAttrNode 트리), binding(바인딩 해석, getCurrentValue)
│  │  │  ├─ write/          # 쓰기: update(update(), updateAll() — 바인딩 찾기·가드·속성 편집), edit-source(innerText/innerHTML/richtext/속성 편집기)
│  │  │  ├─ values/         # 값: value(AST → JS 값), editable-value(객체·배열의 편집 가능한 리프), value-expression(JS 값 → 표현식), function-source(함수 값 판별, 실행 안 함), validate(바인딩 값 검증)
│  │  │  └─ structure/      # 구조 편집: items(배열 아이템), array-source(밀집 배열 구간), children(자식 JSX 구간), tree(id 재발급·채우기, clone)
│  │  └─ tailwind/          # Tailwind 관련 유틸
│  ├─ constants/            # index.ts: 상수, 정규식, 기본 템플릿 / palette-sections.ts: 기본 팔레트 섹션 (PALETTE_SECTIONS, 일반 요소와 Tailwind 클래스, 모듈 불필요)
│  ├─ types/index.ts        # TypeScript 타입 정의
│  ├─ index.tsx             # 라이브러리 공개 API (Live 및 합성 컴포넌트)
│  ├─ index.css, tokens.css # dist/style.css 진입점(레이어 순서, ui-kit 스타일은 없음) / 에디터 UI의 --live-editor-* 토큰
│  └─ main.tsx              # 로컬 개발 앱 진입점
├─ demos/                   # 문서용 독립 iframe 데모
├─ website/                 # Docusaurus 문서 사이트
├─ .changeset/              # changesets (버전/체인지로그)
├─ package.json
├─ vite.config.ts
├─ vitest.config.ts         # 테스트 설정
├─ tsdown.config.ts         # 라이브러리 빌드 설정
└─ tsconfig.app.json
```

---

## 핵심 데이터 흐름

```text
코드 문자열 (PreviewContext)
  → compile() — Babel 인브라우저 트랜스파일 + 캐시
  → 호스트의 new Function()으로 모듈 실행
  → React 렌더링 (iframe/Shadow DOM/호스트 DOM 선택)
  → 사용자가 DnD/패널로 요소 편집
  → AST 변환 (update()/updateAll() 등) → 새 코드 문자열
  → PreviewContext 업데이트 → 미리보기 재렌더링
```

---

## 주요 파일 요약

| 파일                                     | 역할                                                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/utils/index.ts`                     | 공개 `./utils` 배럴: `compile()`, `cn()`, `preloadScripts()`, 섹션 헬퍼 등을 재수출. UI kit을 import하지 않음 (`check-node-entries.mjs`로 검사)                                 |
| `src/utils/ast/`                         | 공개: `extract()`, `update()`/`updateAll()`, `validateBindingValue()` 등. 내부 코드는 배럴 대신 모듈 파일에서 import — 모듈 구조는 [ast 스킬](.claude/skills/ast/SKILL.md) 참고 |
| `src/constants/index.ts`                 | `DATA_ATTR`, `REGEX`, `BINDING_PROP`, `DEFAULT_TEMPLATE`, `PALETTE_SECTIONS`(재수출, 정의는 `palette-sections.ts`)                                                              |
| `src/types/index.ts`                     | `Module`, `Section` 타입                                                                                                                                                        |
| `src/components/context/states.ts`       | `PreviewContext`, `ErrorContext`, `usePreview()`, `useError()`                                                                                                                  |
| `src/components/preview/client.tsx`      | 코드 컴파일 → 프레임 내 컴포넌트 렌더링                                                                                                                                         |
| `src/components/frame/iframe/iframe.tsx` | iframe DOM/CSS 격리 + 스타일 동기화 + 자동 높이                                                                                                                                 |

---

## 프로젝트 컨벤션

### 디렉토리 패턴

- 디렉토리명은 kebab-case (`error/`, `dnd/panel/` 등)
- "그룹화된" 컴포넌트(하위 컴포넌트를 가진 부모, 예: `error/`, `editor/`, `frame/`)는 하위 컴포넌트마다 파일 하나만 감싼 서브 디렉토리를 만들지 않고 **같은 폴더 내 named file**로 둔다 (예: `error/boundary.tsx`, `editor/core.tsx`) — `ui-kit`의 `input/` 컴포넌트와 동일한 패턴. 폴더에 서로 다른 영역이 섞이면 기능 하위 폴더로 나눈다(예: `dnd/panel/`의 `items/`, `children/`, `fields/`, `selection/`)
- `index.ts`는 그 파일들을 import해서 조합/재수출만 하는 얇은 **barrel**. 정적 프로퍼티로 합성되는 경우(`Editor.Core`, `Error.Boundary` 등)는 barrel에서 조합하고, 구현 파일(`error.tsx` 등)은 원래 export 식별자명을 그대로 유지 — barrel에서만 import 시점에 별칭을 준다
- 새로 쓰는 파일과 barrel은 **named export**로 쓴다(공유 `coding-style` 스킬 K2, F2). 별칭도 named import로 준다: `import { Error as ErrorImpl } from './error'`. 지금 default export인 파일(예: `error/error.tsx`, 그래서 barrel이 `import ErrorImpl from './error'`)은 그 파일을 고칠 때 바꾸되, export 방식 변경은 동작 변경과 다른 커밋으로 낸다
- 공개 진입점의 default export는 다음 major 버전까지 유지한다. 루트의 `export default App`(`import Live from '@jbpark/live-editor'`)과 `./provider`, `./dnd`, `./editor`, `./preview`, `./error`의 `default`가 그렇다. 바꾸면 소비자의 import가 깨진다(K2 엣지 케이스). 내부 파일과 barrel은 각 subpath가 내보내는 이름이 그대로인 한 named로 옮겨도 된다
- 정적으로 합성되지 않고 내부적으로만 쓰이거나 직접 subpath import되는 하위 파일(예: `editor/core.tsx`, `context/states.ts`)은 barrel을 거치지 않고 그대로 둔다
- 일반 규칙과 기존 중첩 구조를 옮기는 절차는 공유 `coding-style` 스킬의 "F. 서브컴포넌트가 있는 컴포넌트의 파일 구조"를 따른다
- 한 폴더에 서로 다른 화면 영역·기능의 파일이 평평하게 쌓이면 기능 단위 하위 폴더(`items/`, `fields/`)로 나눈다. `hooks/`·`utils/` 같은 기술 유형 폴더는 만들지 않고, 파일 하나만 감싸는 폴더도 만들지 않는다. `dnd/` 아래 기능 하위 폴더(`canvas/`, `state/`, `palette/`)는 배럴 없이 파일을 직접 import 하므로(2026-10 확인) 새 기능 폴더도 그렇게 둔다. 기존 폴더를 옮길 때는 import 관계로 나눈 안을 먼저 정하고, 배치만 바꾸는 커밋으로 낸다(공유 `coding-style` 스킬 I절)
- `src`, `demos`, `website/src` 아래에 대문자로 시작하는 파일·디렉토리는 없다. 확인 명령(출력이 비어야 정상):

  ```bash
  git ls-files src demos website/src | tr '/' '\n' | grep -E '^[A-Z]' | sort -u
  ```

### 재사용 가능한 UI/훅은 공유 라이브러리에 먼저

새 컴포넌트/기능을 만들 때 그 안의 UI 요소나 훅이 이 저장소를 넘어 재사용될 만하면(예: 범용 UI 프리미티브, 특정 도메인에 안 묶인 상태/이벤트 훅), 여기에 바로 구현하지 말고 **`ui-kit`(UI 컴포넌트) / `use-hooks`(React 훅)에 먼저 구현 → 머지/배포 → 여기서는 그 패키지를 의존성으로 가져다 쓰기**. 이 저장소의 AST 변환 로직처럼 이 앱 도메인 자체에 강하게 결합된 것만 로컬 구현이 맞다. 판단 기준/절차는 공유 `shared-library-first` 스킬 참고 — `useHistoryState`/`useDebouncedCallback`/`useLocalStorage`/`useIsClient`(`@jbpark/use-hooks`)가 이 패턴으로 처리된 실제 사례.

### 경로 alias

```text
~/* → ./src/*
```

TypeScript와 Vite/Vitest 설정에 같은 별칭을 사용합니다.

### 주석

- 주석은 지금 코드를 처음 읽는 사람을 위해 씁니다. 무엇을 하는지 먼저 쓰고, 이유는 지켜야 할 제약일 때만 현재형으로 쓰며, 과거 이야기는 이슈 번호(`(#450)`)로 대신합니다. 자세한 규칙과 예시는 공유 `coding-style` 스킬의 "C. 주석 작성"을 따릅니다.

### boolean 이름

- 값과 상태는 `isOpen`, `hasError`처럼 `is`/`has`/`can`을 붙이고, prop은 `open`, `disabled`처럼 접두사 없이 짓습니다. 판별 함수는 `isX(value)`입니다. 자세한 기준은 공유 `coding-style` 스킬의 "D. boolean 이름 짓기"를 따릅니다.

### CSS

- 라이브러리 UI(`src/components/`)는 **CSS Modules**(`*.module.css`)로 씁니다. Tailwind 클래스는 쓰지 않습니다. `dist/style.css`에 Tailwind를 컴파일해 넣지 않으므로, 쓰면 호스트에서 스타일이 빠집니다
- 각 모듈 파일은 규칙을 `@layer components { ... }` 안에 둡니다. 호스트의 Tailwind 유틸리티나 레이어 밖 규칙이 이기게 하기 위해서입니다. 호출하는 쪽이 `className`으로 덮어쓰는 기본 컴포넌트(`chrome/button.tsx`)는 `@layer components.primitives`에 둡니다
- 색·글자 크기·radius는 `src/tokens.css`의 `--live-editor-*` 토큰을 씁니다. 다크 값은 같은 파일의 `[data-theme='dark']`, `.dark` 블록에 둡니다
- 호스트 reset이 꺼 둘 수 있는 속성(`appearance` 등)은 직접 지정합니다
- 클래스 조합은 `cn()`(`clsx` + `tailwind-merge`)으로 합니다
- inline style은 미리보기 프레임 내부(프레임에 라이브러리 스타일시트가 없을 수 있음)나 동적 스타일에만 사용
- 로컬 개발 앱(`src/pages/`)과 데모는 Tailwind를 씁니다. `src/pages/index.css`가 Tailwind를 import하고, Prettier의 `tailwindStylesheet`도 이 파일을 가리킵니다

### 상태 관리

- 전역 상태: `PreviewContext` (코드), `ErrorContext` (에러)
- Redux/Zustand 없음 — 순수 React Context + hooks

### 컴파일 & 캐시

- `compile(code, modules)` — 바운디드 LRU 캐시 (최대 50개)
- Babel의 TypeScript/React 프리셋과 CommonJS 모듈 변환으로 변환하고 호스트에서 모듈 실행. 모든 문서를 TypeScript로 파싱하고(#713), ES5로 낮추는 `env` 프리셋은 쓰지 않음(#717)
- 캐시 일치 조건: 원본 코드 + 정렬한 모듈 이름·값 스냅샷. 객체/함수는 참조, 원시값은 `Object.is`로 비교하며 서로 다른 모듈 조합도 50개 LRU 한도 안에서 별도 보관
- 문서 파싱 캐시는 `src/utils/ast/document/parse.ts`, 섹션 미리보기 캐시는 `src/utils/ast/document/preview.ts`에서 관리

---

### Changeset

- PR에 `.changeset/*.md`가 없으면 `changeset-draft.yml`이 PR 브랜치에 초안 changeset 커밋을 push합니다. 모델이 쓴 문구와 bump라 실제 변경과 맞지 않을 수 있습니다.
- 일부러 changeset을 넣지 않는 PR(아직 배포되지 않은 변경을 다듬는 PR, 문서·CI·리팩터링만 바꾸는 PR 등)에는 `pnpm changeset --empty`로 빈 changeset을 넣습니다. bump와 CHANGELOG 항목 없이 draft만 건너뜁니다. 빈 changeset만 쌓인 상태의 Version PR은 그 파일을 지우기만 하고 버전은 그대로입니다.
- 머지를 확인할 때 PR head SHA가 로컬 tip과 다르면, 추가된 커밋(`git log <local>..<head>`)을 확인합니다. 봇이 넣은 changeset이 다음 Version PR의 CHANGELOG와 GitHub Release로 그대로 나갑니다(4.5.0에서 실제로 발생).
- 버전·배포 흐름 전체는 [version-management 스킬](.claude/skills/version-management/SKILL.md)을 참고합니다.

## 개발 명령어

개발·빌드는 CI와 같은 Node 24 계열(24.11 이상)과 `package.json`의 `packageManager`에 고정된 pnpm 버전을 사용합니다(Corepack을 켜면 자동으로 그 버전이 쓰입니다). 루트와 `website/`는 각각 잠금 파일 기준으로 설치합니다.

```bash
pnpm install --frozen-lockfile
pnpm --dir website install --frozen-lockfile
pnpm dev           # Vite 개발 서버 (HMR)
pnpm build         # 타입 체크 + 라이브러리 빌드 (tsdown)
pnpm build:demos   # 문서용 iframe 데모 빌드
pnpm check-types   # tsc -b 타입 체크만
pnpm check-api-surface # 빌드된 dist의 export 목록을 스냅샷과 비교 (pnpm build 후, 의도한 변경은 --update)
pnpm lint          # ESLint
pnpm knip          # 안 쓰는 export·파일 검사 (CI에서 실행, 설정은 knip.jsonc)
pnpm test          # Vitest 1회 실행
pnpm test:coverage # Vitest 1회 실행과 커버리지 요약 (CI에서 실행, 설정은 vitest.config.ts)
pnpm test:watch    # Vitest watch 모드
pnpm bench         # Vitest 벤치마크
pnpm build:demo    # 로컬 앱을 dist-demo에 빌드
pnpm exec vite preview --outDir dist-demo # 로컬 앱 빌드 미리보기
pnpm --dir website start # 라이브러리·데모 빌드와 캐시 정리 후 문서 개발 서버 실행 (라이브러리 변경은 재실행해야 반영)
pnpm --dir website typecheck # 문서 타입 검사
pnpm --dir website build # 라이브러리·데모 선행 빌드 후 문서 빌드
```

---

## 주의사항

1. **실행 경계** — 미리보기는 `compile()` 경로를 사용합니다. 현재 코드는 호스트 권한으로 실행되므로 신뢰할 수 있는 코드만 다룹니다. iframe의 `sandbox` 속성을 JavaScript 격리로 간주하지 않습니다
2. **소스 보존 편집** — 공유·캐시 AST를 직접 변경하지 않습니다. 기존 소스 구간 편집(`applyEdits` 등)을 사용하고 필요한 조각만 생성해 변경하지 않은 원문을 보존합니다
3. **Fragment 래핑 주의** — JSX 조각 파싱 경로에서 `wrap()`/`unwrap()`을 짝지어 사용합니다. 전체 문서나 단일 표현식 파싱까지 일괄 래핑하지 않습니다
4. **data-id 보존** — Canvas ↔ AST 매핑 키이므로 변환 과정에서 손실되지 않도록 주의
5. **캐시 유효성** — 코드와 주입 모듈 모두 결과에 영향을 줍니다. 모듈 구현을 바꿀 때는 새 모듈 객체와 새 `modules` 맵을 전달합니다. 내부 속성을 직접 변경하는 것은 자동 감지하지 않습니다. 직접 `compile()`을 호출한다면 `clearCompilationCache()` 후 다시 호출할 수 있지만, 캐시 초기화만으로 React 재렌더나 훅 재계산이 발생하지는 않습니다

---

## 기술 스택

| 영역   | 기술                                                                 |
| ------ | -------------------------------------------------------------------- |
| Core   | React 19, TypeScript 6                                               |
| 번들러 | Vite 8 (dev), tsdown (lib build)                                     |
| DnD    | @dnd-kit/core, sortable, modifiers                                   |
| 에디터 | @uiw/react-codemirror (CodeMirror 6)                                 |
| UI     | CSS Modules, lucide-react (선택형 `/ui-kit` 진입점만 @jbpark/ui-kit) |
| AST    | @babel/standalone (인브라우저)                                       |

---

라이브러리는 tsdown으로 ESM과 타입 선언을 빌드합니다. `package.json`의 `/provider`, `/editor`, `/dnd`, `/preview`, `/error`, `/utils`, `/runtime`, `/ui-kit` 및 AST/Tailwind 하위 진입점으로 기능별 import를 제공합니다. `Live.Dnd`는 `Palette`, `Canvas`, `Panel`, `Layout`과 커스텀 패널용 훅을 공개합니다.

## 공유 스킬

모든 pjb0811 저장소가 함께 쓰는 **결정**(언어, 트레일러, 코드 스타일 기본값 등)은 공개 저장소 [`pjb0811/skills`](https://github.com/pjb0811/skills)의 [`global/CLAUDE.md`](https://github.com/pjb0811/skills/blob/main/global/CLAUDE.md)에, **절차**는 같은 저장소의 전역 Claude Code 스킬에 있습니다. 둘을 설치하지 않은 에이전트는 이 파일의 요약을 따릅니다.

| 스킬                                  | 용도                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `commit`, `pr`, `issue`               | 커밋 메시지, PR·이슈 본문                                                                                                                                                                                                                                                                            |
| `coding-style`                        | 컨벤션, 일괄 리네임, 주석(C), boolean 이름(D), 중괄호(E), 서브컴포넌트 구조(F), 빈 줄(G), 컴포넌트 내부 순서(H), 기능 단위 하위 폴더(I), 긴 클래스명(J), 함수·export·타입 작성 방식(K: 화살표 함수, named export, props 구조 분해, enum 금지, `handleX` 핸들러, 중첩 삼항 금지), 정리 대상과 순서(L) |
| `changesets-release`, `publish-check` | 릴리스 흐름과 배포 전 점검                                                                                                                                                                                                                                                                           |
| `shared-library-first`                | 재사용 UI는 ui-kit, 훅은 use-hooks에 먼저 구현                                                                                                                                                                                                                                                       |
| `ref-verification`                    | 저장소 상태를 작업 트리가 아니라 git ref 기준으로 확인                                                                                                                                                                                                                                               |
| `repo-settings`                       | 저장소 GitHub 설정(머지 방식, auto-merge, 기본 브랜치 ruleset)을 표준에 맞춤                                                                                                                                                                                                                         |

### 커밋 메시지

- `type(scope): summary`: 영어 명령문, 소문자로 시작, 마침표 없음, gitmoji 없음.
- 스코프는 변경이 한 영역에 한정될 때만 붙입니다. 브랜치 이름은 쓰지 않습니다.
- 호환성을 깨는 변경은 타입이나 스코프 뒤에 `!`를 붙입니다(`refactor(api)!: …`).
- 본문은 무엇을 바꿨는지 구체적으로 쓴 `-` 불릿입니다. 호환성을 깨는 변경이면 무엇이 깨지고 무엇으로 대체하는지 씁니다.
- `Co-Authored-By` 같은 트레일러는 붙이지 않습니다.
- 작성자는 `pjb0811 <pjb0811@gmail.com>`입니다. 커밋 전에 이 저장소에서 `git config user.name`과 `git config user.email`이 그 값인지 확인합니다(저장소 설정이 전역 설정보다 우선합니다). 이미 push한 커밋은 고치지 않습니다. GitHub에서 squash merge한 커밋은 GitHub 계정 설정을 따르므로 확인 대상이 아닙니다.

### 이슈·PR

- 제목과 본문, changeset 요약은 영어로 씁니다. 사용자와의 대화는 사용자의 언어로 합니다.
- 본문만 읽고 재현·검증할 수 있게 씁니다. 실행한 검사와 결과를 적고, 하지 않은 검사는 하지 않았다고 씁니다.
- `Generated with …` 같은 AI 도구 문구나 서명은 넣지 않습니다.

### 중괄호, 빈 줄, 컴포넌트 내부 순서

이 저장소의 ESLint 설정(`eslint.config.js`)은 `.ts`/`.tsx`에서 중괄호(`curly: ['error', 'all']`), 중첩 삼항(`no-nested-ternary`), `enum`(`no-restricted-syntax`)을 검사합니다(#819). `padding-line-between-statements`와 함수 컴포넌트 안의 순서는 정하지 않으므로(2026-12 확인), 새로 쓰거나 크게 고친 코드에는 아래 기본값을 적용합니다. 손대지 않은 코드는 이 이유만으로 고치지 않습니다.

- `if`/`else`/`for`/`while` 본문은 한 줄이라도 중괄호로 감쌉니다. lint가 검사합니다.
- 선언 뒤, 연속된 가드절 사이, `return` 앞(블록의 첫 문장이 아닐 때)에 빈 줄을 한 줄 넣습니다. 한 덩어리로 읽히는 문장은 붙여 둡니다.
- 함수 컴포넌트와 커스텀 훅 안은 외부 훅(context, 커스텀 훅) → 상태·ref → 파생 값·`useMemo` → 핸들러·`useCallback` → 이펙트 → early return → JSX(훅은 값) 순서로 쓰고, 그룹 사이에 빈 줄을 둡니다. 모든 훅은 early return보다 앞에 두고, 의존성 배열에 넣는 값은 그보다 위에 선언합니다. 이 둘과 순서가 부딪히면 이 둘이 우선입니다.

### 저장소 스킬

| 스킬                    | 경로                                    | 설명                                                     |
| ----------------------- | --------------------------------------- | -------------------------------------------------------- |
| `ast`                   | `.claude/skills/ast/`                   | `src/utils/ast/` 모듈 맵, 의존 방향, 소스 보존 편집 규칙 |
| `binding-field`         | `.claude/skills/binding-field/`         | 바인딩 타입·제약 추가 시 고칠 곳과 호환성 함정           |
| `ui-messages`           | `.claude/skills/ui-messages/`           | UI 문구 키 추가, 한국어 세트 두 곳 동기화                |
| `verify`                | `.claude/skills/verify/`                | 변경 종류별로 돌릴 검사                                  |
| `version-management`    | `.claude/skills/version-management/`    | 이 저장소의 패키지·배포 세부 사항                        |
| `react-best-practices`  | `.claude/skills/react-best-practices/`  | Vercel, React 성능 규칙                                  |
| `composition-patterns`  | `.claude/skills/composition-patterns/`  | Vercel, 컴포넌트 합성 패턴                               |
| `web-design-guidelines` | `.claude/skills/web-design-guidelines/` | Vercel, UI·접근성 리뷰                                   |
| `writing-guidelines`    | `.claude/skills/writing-guidelines/`    | Vercel, 문서 문체 리뷰                                   |
| `deploy-to-vercel`      | `.claude/skills/deploy-to-vercel/`      | Vercel, 문서 사이트 배포                                 |

Vercel 스킬은 [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) `063bee9`에서 수정 없이 가져왔습니다(패키징 파일 `Archive.zip` 제외). 2026-12-28 확인 시점에 upstream `main`(`18e8440`)이 10커밋 앞서 있습니다(`gh api repos/vercel-labs/agent-skills/compare/063bee9...main -q .ahead_by`로 다시 확인). `.prettierignore`에 있어 포매터가 바꾸지 않습니다. 갱신할 때는 새 커밋에서 디렉터리를 다시 복사하고 이 커밋을 바꿉니다.
