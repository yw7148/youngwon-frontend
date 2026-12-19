import { exampleEdges, exampleNodes } from './map.mjs';
import { createGraph } from './graph.mjs';
import { rewritePath, promptLimit, rewriteResult, validKeyword } from './contract.mjs';
import { parseNodeReference } from './node-reference.mjs';

const $ = id => document.getElementById(id);
function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value) item.textContent = value;
  if (className) item.className = className;
  return item;
}
function createSearch(toggle, panel, { nodes, chooseNode }) {
  const query = panel.querySelector('input');
  const list = panel.querySelector('ul');
  const empty = panel.querySelector('p');
  const normalize = value => value.normalize('NFKC').toLowerCase();
  let matches = [], current = -1, composing = false;

  function pointTo(index) {
    if (current >= 0) list.children[current].setAttribute('aria-selected', 'false');
    current = index;
    const option = list.children[index];
    option.setAttribute('aria-selected', 'true');
    query.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }

  function results() {
    const raw = query.value.trim();
    const byReference = raw.startsWith('ethos:');
    const reference = byReference && parseNodeReference(raw);
    const text = normalize(raw);
    const terms = text.split(/\s+/);
    matches = text ? nodes.filter(node => {
      if (byReference) return reference?.lab === true && reference.id === node.id;
      const searchable = normalize(node.keyword);
      return terms.every(term => searchable.includes(term));
    }) : [];
    current = -1;
    query.removeAttribute('aria-activedescendant');
    list.hidden = !matches.length;
    query.setAttribute('aria-expanded', String(!list.hidden));
    empty.textContent = byReference && reference && !reference.lab ? '이 지도에서 사용할 수 없는 참조입니다.'
      : text && !matches.length ? '검색 결과가 없습니다.' : '';
    list.replaceChildren(...matches.map((node, index) => {
      const option = element('li');
      option.id = `search-option-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = node.keyword;
      option.addEventListener('click', () => choose(node.id));
      return option;
    }));
    list.scrollTop = 0;
  }

  function close(restoreFocus = false) {
    if (panel.hidden) return false;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    query.setAttribute('aria-expanded', 'false');
    query.removeAttribute('aria-activedescendant');
    composing = false;
    if (restoreFocus) toggle.focus({ preventScroll: true });
    return true;
  }

  function choose(id) {
    if (composing) return;
    close(true);
    chooseNode(id);
  }

  toggle.addEventListener('click', () => {
    if (close(true)) return;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    results();
    query.focus({ preventScroll: true });
    query.select();
  });
  query.addEventListener('input', event => {
    if (!composing && !event.isComposing) results();
  });
  query.addEventListener('compositionstart', () => { composing = true; });
  query.addEventListener('compositionend', () => { composing = false; results(); });
  query.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || composing || !matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const last = matches.length - 1;
      pointTo(event.key === 'ArrowDown' ? (current === last ? 0 : current + 1) : (current <= 0 ? last : current - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(matches[Math.max(0, current)].id);
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target) && !toggle.contains(event.target)) close();
  });
  return {
    close, isComposing: () => composing,
    refresh: () => { if (!panel.hidden && !composing) results(); },
  };
}

const nodes = exampleNodes.map(node => ({ ...node, keyword: node.label.split(' · ').at(-1) }));
const defaultKeywords = new Map(nodes.map(node => [node.id, node.keyword]));
const storageKey = 'devhub-ethos-keywords-v1';
const earlier = new Map();
try {
  // A new tab with an opener can inherit a copy of its session storage.
  if (window.opener) {
    window.opener = null;
    sessionStorage.removeItem(storageKey);
  }
  const changes = JSON.parse(sessionStorage.getItem(storageKey));
  for (const node of nodes) {
    const change = changes?.[node.id];
    if (!validKeyword(change?.keyword)) continue;
    node.keyword = change.keyword;
    if (validKeyword(change.earlier) && change.earlier !== change.keyword) earlier.set(node.id, change.earlier);
  }
} catch { /* The map still works if session storage is unavailable. */ }

const drafts = new Map();
const feedback = new Map();
const pending = new Map();
let active, composing = false, imeEnter = false;

$('app').innerHTML = `
  <main id="ethos-map" class="map" tabindex="-1" aria-label="Ethos 실험실">
    <div id="stage" class="stage"><canvas aria-hidden="true"></canvas><div class="world"></div></div>
    <div class="map-identity">
      <a href="/#lab" class="map-icon" aria-label="DevHub 실험실로 돌아가기" title="DevHub 실험실">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>
      </a>
      <h1 class="brand-wordmark">Ethos</h1>
    </div>
    <button id="search-toggle" class="map-icon search-toggle" type="button" aria-label="키워드 검색" title="키워드 검색" aria-expanded="false" aria-controls="search-panel">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg>
    </button>
    <div id="search-panel" class="search-panel" role="search" aria-label="가치 구름" hidden>
      <input type="search" role="combobox" aria-label="키워드나 실험실 ID 검색" aria-autocomplete="list" aria-controls="search-results" aria-expanded="false" placeholder="키워드나 실험실 ID 검색" autocomplete="off" spellcheck="false">
      <ul id="search-results" role="listbox" aria-label="검색 결과" hidden></ul>
      <p class="search-empty" role="status"></p>
    </div>
    <div id="zoom" class="zoom" role="group" aria-label="지도 보기 설정">
      <button id="minus" type="button" aria-label="축소">−</button><button id="plus" type="button" aria-label="확대">+</button><button id="fit" type="button" class="fit">전체 보기</button>
    </div>
    <form id="composer" class="composer" aria-label="실험실 키워드 바꾸기">
      <div class="composer-feedback">
        <span id="rewrite-status" role="status"></span>
        <button id="undo" type="button" hidden>되돌리기</button>
        <button id="cancel" type="button" hidden>취소</button>
      </div>
      <span id="target" class="composer-target" hidden></span>
      <input id="prompt" type="text" aria-label="키워드 변경 요청" maxlength="${promptLimit}" placeholder="키워드를 골라 바꿔 보세요" autocomplete="off" enterkeyhint="send" disabled>
      <button id="send" class="send" type="submit" aria-label="변경 요청 보내기" title="보내기" disabled>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 18V6m-5 5 5-5 5 5"/></svg>
      </button>
    </form>
  </main>`;

const composer = $('composer');
const prompt = $('prompt');
const target = $('target');
const send = $('send');
const undo = $('undo');
const cancel = $('cancel');
const selected = () => nodes.find(node => node.id === active);
const graph = createGraph($('stage'), { composer, zoomControls: $('zoom'), nodes, edges: exampleEdges, onSelect: select });
const search = createSearch($('search-toggle'), $('search-panel'), { nodes, chooseNode: select });

function renderComposer() {
  const node = selected();
  const busy = pending.has(active);
  target.hidden = !node;
  target.textContent = node?.keyword ?? '';
  target.title = target.textContent;
  prompt.disabled = !node;
  prompt.placeholder = node ? '어떻게 바꿀까요?' : '키워드를 골라 바꿔 보세요';
  send.disabled = !node || busy || composing || !prompt.value.trim();
  $('rewrite-status').textContent = busy ? 'Ethos AI가 이름을 생각하는 중…' : feedback.get(active) ?? '';
  undo.hidden = !earlier.get(active);
  undo.disabled = busy;
  cancel.hidden = !busy;
}

function select(id) {
  if (active !== id) {
    active = id;
    prompt.value = drafts.get(id) ?? '';
  }
  graph.select(id);
  renderComposer();
}

function fit() {
  select(null);
  graph.fit();
}

function setDraft(id, value) {
  if (value) drafts.set(id, value);
  else drafts.delete(id);
  if (active === id && prompt.value !== value) prompt.value = value;
}

function updateKeyword(node, keyword) {
  node.keyword = keyword;
  graph.update(node.id, keyword);
  search.refresh();

  const changes = Object.fromEntries(nodes
    .filter(node => node.keyword !== defaultKeywords.get(node.id) || earlier.has(node.id))
    .map(node => [node.id, { keyword: node.keyword, earlier: earlier.get(node.id) }]));
  try {
    if (Object.keys(changes).length) sessionStorage.setItem(storageKey, JSON.stringify(changes));
    else sessionStorage.removeItem(storageKey);
  } catch { /* The edit remains available in the current page. */ }
}

function applyRewrite(node, keyword) {
  if (keyword !== node.keyword) {
    earlier.set(node.id, node.keyword);
    updateKeyword(node, keyword);
    feedback.set(node.id, 'Ethos AI가 바꿨어요.');
  } else feedback.set(node.id, '이미 사용 중인 이름이에요.');
}

async function requestRewrite(keyword, request, controller) {
  const timeout = setTimeout(() => controller.abort(new DOMException('Rewrite timed out', 'TimeoutError')), 35_000);
  try {
    const response = await fetch(rewritePath, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      cache: 'no-store', redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify({ keyword, prompt: request }),
    });
    if (!response.ok) return null;
    return rewriteResult(await response.json(), keyword, request);
  } catch { return null; }
  finally { clearTimeout(timeout); }
}

composer.addEventListener('submit', async event => {
  event.preventDefault();
  const node = selected();
  const draft = prompt.value;
  const request = draft.trim();
  if (!node || !request || composing || imeEnter || pending.has(node.id)) return;
  const controller = new AbortController();
  pending.set(node.id, controller);
  renderComposer();
  const fromModel = await requestRewrite(node.keyword, request, controller);
  pending.delete(node.id);
  if (fromModel && !controller.signal.aborted) {
    if (drafts.get(node.id) === draft) setDraft(node.id, '');
    applyRewrite(node, fromModel);
  } else {
    const canceled = controller.signal.reason?.name === 'AbortError';
    feedback.set(node.id, canceled ? '변경 요청을 취소했어요.' : 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.');
  }
  renderComposer();
});

undo.addEventListener('click', () => {
  const node = selected();
  const previous = earlier.get(active);
  if (!node || !previous || pending.has(active)) return;
  earlier.delete(active);
  updateKeyword(node, previous);
  feedback.set(active, '되돌렸어요.');
  renderComposer();
});
cancel.addEventListener('click', () => {
  pending.get(active)?.abort();
  prompt.focus({ preventScroll: true });
});
window.addEventListener('pagehide', () => {
  for (const controller of pending.values()) controller.abort();
});
prompt.addEventListener('input', () => {
  setDraft(active, prompt.value);
  renderComposer();
});
prompt.addEventListener('compositionstart', () => { composing = true; renderComposer(); });
prompt.addEventListener('compositionend', () => {
  composing = false;
  setDraft(active, prompt.value);
  renderComposer();
});
prompt.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229 || composing)) {
    imeEnter = true;
    setTimeout(() => { imeEnter = false; }, 0);
  }
});
$('minus').addEventListener('click', () => graph.zoom(1 / 1.24));
$('plus').addEventListener('click', () => graph.zoom(1.24));
$('fit').addEventListener('click', fit);
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || composing || search.isComposing()) return;
  if (search.close(true)) event.preventDefault();
  else if (active) {
    event.preventDefault();
    select(null);
  }
});

const viewport = window.visualViewport;
if (viewport) {
  const updateHeight = () => {
    if (viewport.scale === 1) document.body.style.setProperty('--visible-height', `${viewport.height}px`);
  };
  viewport.addEventListener('resize', updateHeight);
  updateHeight();
}
