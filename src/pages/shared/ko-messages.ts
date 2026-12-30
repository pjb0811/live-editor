import type { LiveMessages } from '~/components/context/messages';

// Every editor text in Korean, typed as the full `LiveMessages` so a key the
// library adds later shows up here as a type error. The Localization docs
// page shows this same set as its example (#524).
export const KO_MESSAGES: LiveMessages = {
  section: {
    moveUp: '섹션 위로 이동',
    moveDown: '섹션 아래로 이동',
    duplicate: '섹션 복제',
    delete: '섹션 삭제',
    locked: '잠김',
  },
  canvas: {
    palette: '컴포넌트',
    properties: '속성',
    close: '닫기',
    resizePalette: '컴포넌트 영역 크기 조절',
    resizePanel: '속성 영역 크기 조절',
    pickElement: '요소 선택',
    pickElementActive: '편집할 요소를 클릭하세요. Esc로 취소합니다.',
    dropHere: '여기에 놓기',
    dropAtBottom: '맨 아래에 추가하려면 여기로 끌어 놓으세요',
    empty: '섹션이 없습니다',
    emptyHintTouch: '컴포넌트를 탭해 추가하세요',
    emptyHintDrag: '왼쪽에서 컴포넌트를 끌어 와 추가하세요',
    syntaxError: '문서에 문법 오류가 있습니다',
    syntaxErrorDetail: '코드에서 오류를 고치면 섹션이 보입니다',
    missingContainer: containerId => `문서에 #${containerId} 요소가 없습니다`,
    missingContainerDetail: containerId =>
      `섹션은 id="${containerId}"인 요소 안에 둡니다`,
    stale:
      '마지막으로 파싱된 버전을 보여 주고 있습니다. 여기서 다시 편집하려면 코드의 문법 오류를 고치세요.',
  },
  palette: {
    search: '컴포넌트 검색',
    noMatches: query => `"${query}"에 맞는 컴포넌트가 없습니다`,
  },
  panel: {
    selectSection: '섹션을 선택하세요.',
    noEditableElements: '편집할 수 있는 요소가 없습니다.',
    locked: '잠긴 섹션입니다. 필드는 여기서 볼 수만 있고 바꿀 수 없습니다.',
    readOnly:
      '문서에 문법 오류가 있습니다. 이 필드는 마지막으로 파싱된 버전의 것이며, 다시 파싱될 때까지 편집할 수 없습니다.',
    expressionPreserved: '이 표현식은 보존되지만 여기서는 편집할 수 없습니다.',
    useCodeEditor: '코드 편집기에서 바꾸세요.',
    invalidValue: '올바르지 않은 값입니다.',
    urlPlaceholder: 'https://example.com',
    emailPlaceholder: 'name@example.com',
    telPlaceholder: '010-1234-5678',
    numberPlaceholder: '숫자를 입력하세요',
    textPlaceholder: '값을 입력하세요',
    noFunction: '없음',
    imagePlaceholder: 'https://example.com/image.png',
    chooseImage: '이미지 선택',
    uploadingImage: '업로드 중…',
    currentValue: value => `현재 값: ${value}`,
    documentSettings: '문서',
  },
  layout: {
    display: '표시 방식',
    direction: '방향',
    wrap: '줄바꿈',
    align: '세로 정렬',
    justify: '가로 배치',
    gap: '간격',
    padding: '안쪽 여백',
    paddingX: '좌우 여백',
    paddingY: '상하 여백',
    columns: '그리드 열',
    unset: '지정 안 함',
  },
  items: {
    heading: count => `항목 (${count})`,
    add: '항목 추가',
    item: position => `항목 ${position}`,
    reorder: item => `${item} 순서 변경`,
    moveUp: '항목 위로 이동',
    moveDown: '항목 아래로 이동',
    delete: '항목 삭제',
    collapseAll: '모두 접기',
    expandAll: '모두 펼치기',
    unreadable:
      '이 값을 목록으로 읽을 수 없습니다. 코드 편집기에서 편집하세요.',
    empty:
      '편집할 항목이 없습니다. 패널은 새 항목의 모양을 추측하지 않고 기존 항목을 복사하므로, 첫 항목은 코드 편집기에서 추가하세요.',
    structureLocked:
      '값은 편집할 수 있지만, 이동·복사·추가·삭제는 spread나 괄호로 감싼 최상위 항목이 없는 배열에서만 됩니다. 이런 구조 변경은 코드 편집기를 쓰세요.',
    noNestedBindings: 'JSX 바인딩이 없습니다',
  },
  children: {
    heading: count => `자식 항목 (${count})`,
    add: '자식 추가',
    child: (position, tagName) => `자식 ${position} (${tagName})`,
    moveUp: '자식 위로 이동',
    moveDown: '자식 아래로 이동',
    delete: '자식 삭제',
    editableBindings: '편집할 수 있는 바인딩:',
    childNodes: '자식 노드:',
  },
  selection: {
    count: count => `${count}개 선택됨`,
    selectAll: '전체 선택',
    duplicate: '선택 항목 복제',
    moveUp: '선택 항목 위로 이동',
    moveDown: '선택 항목 아래로 이동',
    delete: '선택 항목 삭제',
    clear: '선택 해제',
  },
  editErrors: {
    updateFailed: label => `"${label}"을(를) 수정하지 못했습니다`,
    cannotEdit: label => `"${label}"은(는) 패널에서 편집할 수 없습니다`,
    cannotRemove: label => `"${label}"은(는) 지울 수 없습니다`,
    attributeNotFound: property =>
      `이 요소에 "${property}" 속성이 없습니다. data-binding의 property를 확인하세요.`,
    bindingNotDeclared: ({ label, property }) =>
      `이 요소의 data-binding에 ${
        property ? `property "${property}"` : `label "${label}"`
      } 바인딩이 선언되어 있지 않습니다.`,
    duplicateBinding: ({ count, label, property }) =>
      `이 요소에서 바인딩 ${count}개가 ${
        property ? `property "${property}"` : `label "${label}"`
      }을(를) 함께 씁니다. data-binding에서 중복을 지우세요.`,
    reservedProperty: property =>
      `"${property}"은(는) 에디터가 관리하므로 바인딩으로 바꿀 수 없습니다.`,
    requiredProperty: property =>
      `"${property}"은(는) data-binding에서 필수로 지정되어 지울 수 없습니다.`,
    noBinding: '이 요소에는 data-binding 선언이 없습니다.',
    elementNotFound: '이 섹션에서 대상 요소를 찾을 수 없습니다.',
    unsupportedSyntax: property =>
      `"${property}" 표현식은 보존했습니다. 코드 편집기에서 바꾸세요.`,
    invalidFunction: property =>
      `"${property}"에는 함수나 함수 참조만 넣을 수 있습니다. 예: () => {}, handlers.open`,
    selfClosing: property =>
      `이 요소는 self-closing 태그라 "${property}"을(를) 넣을 내용이 없습니다. 코드 편집기에서 닫는 태그를 추가하세요.`,
    checkConsole: '자세한 내용은 콘솔을 확인하세요.',
    syntaxError: '문서에 문법 오류가 있습니다',
    syntaxErrorDetail:
      '캔버스는 마지막으로 파싱된 버전을 보여 줍니다. 코드의 오류를 고친 뒤 다시 편집하세요.',
    missingContainer: containerId => `문서에 #${containerId} 요소가 없습니다`,
    missingContainerDetail: containerId =>
      `섹션은 id="${containerId}"인 요소 안의 <section> 요소입니다. createDocument()로 시작하거나, containerId를 문서에 맞추세요.`,
    sectionParseFailed: '이 섹션을 파싱하지 못했습니다',
    itemsParseFailed: '항목을 파싱하지 못했습니다',
    invalidSection: '이 섹션을 저장할 수 없습니다',
    invalidSectionSyntax: '코드에 문법 오류가 있습니다.',
    invalidSectionCount: '코드에는 <section> 요소가 정확히 하나 있어야 합니다.',
    pasteNotSection: '붙여 넣을 섹션이 없습니다',
    pasteNotSectionDetail:
      '클립보드에 <section> 요소 하나가 들어 있지 않습니다. 캔버스의 섹션이나 그 코드를 복사한 뒤 다시 붙여 넣으세요.',
    sectionLocked: name => `"${name}" 섹션은 잠겨 있습니다`,
    sectionLockedDetail:
      '잠긴 섹션은 캔버스나 패널에서 이동, 복제, 삭제, 편집할 수 없습니다.',
    itemUpdateFailed: '이 항목을 수정하지 못했습니다',
    itemUpdateFailedDetail:
      '원본은 그대로 두었습니다. 구조 편집은 spread가 없는 배열에서만 됩니다. 지원하지 않는 문법은 코드 편집기를 쓰세요.',
    uploadFailed: label => `"${label}" 이미지를 업로드하지 못했습니다`,
    documentNotFound: name =>
      `문서에 최상위 "const ${name} = { ... }"가 없습니다.`,
    documentNotObject: name =>
      `"${name}"은(는) 키 단위로 편집할 수 있는 객체가 아닙니다. 코드 편집기에서 바꾸세요.`,
    documentMissingKey: (name, property) =>
      `"${name}"에 "${property}" 키가 없습니다. 먼저 코드 편집기에서 추가하세요.`,
  },
  announcements: {
    instructions:
      '팔레트 항목에서 Enter를 누르면 캔버스에 추가합니다. 캔버스 섹션에서 Enter는 선택, 위아래 화살표는 이전·다음 섹션으로 이동, Delete는 삭제입니다. Space로 섹션을 들고, 화살표로 옮기고, Space나 Enter로 내려놓습니다. Escape로 취소합니다.',
    section: '섹션',
    pickedUp: name => `${name}을(를) 들었습니다.`,
    movedTo: (name, position, total) =>
      `${name}을(를) ${total}개 중 ${position}번째로 옮겼습니다.`,
    notOver: name => `${name}이(가) 놓을 위치를 벗어났습니다.`,
    droppedAt: (name, position, total) =>
      `${name}을(를) ${total}개 중 ${position}번째에 놓았습니다.`,
    dropped: name => `${name}을(를) 놓았습니다.`,
    cancelled: name => `${name} 이동을 취소했습니다.`,
    itemOver: (name, over) => `${name}이(가) ${over} 위에 있습니다.`,
    itemMoved: (name, over) => `${name}을(를) ${over} 자리로 옮겼습니다.`,
  },
  errors: {
    default: '오류가 발생했습니다',
    compile: '컴파일 오류',
    runtime: '런타임 오류',
    rendering: '렌더링 오류',
    sectionUnavailable: '섹션을 표시할 수 없음',
    sectionNotRendered: '이 섹션은 이 에디터에서 렌더링하지 않습니다.',
    tryAgain: '다시 시도',
    unknown: '알 수 없는 오류',
    unhandledRejection: '처리되지 않은 Promise 거부',
    moduleNotFound: name => `모듈을 찾을 수 없습니다: ${name}`,
    unknownSyntax: '문법 오류',
    unknownRuntime: '실행 중 오류가 발생했습니다',
  },
  validation: {
    required: '필수 항목입니다.',
    min: min => `${min} 이상이어야 합니다.`,
    max: max => `${max} 이하여야 합니다.`,
    pattern: '형식이 맞지 않습니다.',
    url: '올바른 URL이 아닙니다.',
    date: '올바른 날짜가 아닙니다.',
    time: '올바른 시간이 아닙니다.',
    datetime: '올바른 날짜와 시간이 아닙니다.',
    email: '올바른 이메일 주소가 아닙니다.',
    minLength: minLength => `${minLength}자 이상이어야 합니다.`,
    maxLength: maxLength => `${maxLength}자 이하여야 합니다.`,
    step: step => `${step} 단위로 입력해야 합니다.`,
    minItems: minItems => `항목이 ${minItems}개 이상이어야 합니다.`,
    maxItems: maxItems => `항목이 ${maxItems}개 이하여야 합니다.`,
    minDate: minDate => `${minDate} 이후 날짜여야 합니다.`,
    maxDate: maxDate => `${maxDate} 이전 날짜여야 합니다.`,
    protocol: protocols => `${protocols.join(', ')} 주소만 사용할 수 있습니다.`,
    notAnOption: '목록에 있는 값 중에서 고르세요.',
  },
};
