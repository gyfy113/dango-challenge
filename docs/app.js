const find = (id) => document.getElementById(id);
const holes = [...document.querySelectorAll('.hole')];
const playButton = find('start');
const gameStatus = find('game-status');
const clock = find('time');
const scoreLabel = find('score');
const inlineScore = find('score-inline');
const bestLabel = find('best');
const bestKey = 'dango-park.best';
const roundLength = 20_000;
let best = 0;
try {
  best = Math.max(0, Number.parseInt(localStorage.getItem(bestKey), 10) || 0);
} catch {
  // The round can still run with an in-memory record.
}
bestLabel.textContent = best;

let round = null;
let active = 4;

function setSidebar(open) {
  const toggle = find('sidebar-toggle');
  const label = open ? '收起侧栏' : '展开侧栏';
  find('workspace').dataset.sidebar = open ? 'open' : 'closed';
  find('sidebar').hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
}

find('sidebar-toggle').addEventListener('click', (event) => {
  setSidebar(event.currentTarget.getAttribute('aria-expanded') !== 'true');
});
find('comments-link').addEventListener('click', () => setSidebar(true));

function setScore(score) {
  scoreLabel.textContent = score;
  inlineScore.textContent = score;
}

function setActive(index) {
  active = index;
  holes.forEach((hole, number) => {
    const ready = number === index;
    hole.classList.toggle('active', ready);
    hole.setAttribute('aria-label', `点第 ${number + 1} 格${ready ? '，角色在这里' : ''}`);
  });
}

function moveTarget() {
  const step = 1 + Math.floor(Math.random() * (holes.length - 1));
  setActive((active + step + holes.length) % holes.length);
  const elapsed = performance.now() - round.started;
  const delay = Math.max(480, 1080 - elapsed / 32);
  round.nextMove = window.setTimeout(moveTarget, delay);
}

function finishRound() {
  const { score, nextMove } = round;
  round = null;
  clearTimeout(nextMove);
  setActive(-1);
  clock.textContent = '0.0';
  clock.setAttribute('aria-label', '剩余 0 秒');
  gameStatus.textContent = `时间到！本轮点中 ${score} 次。`;
  if (holes.includes(document.activeElement)) playButton.focus();
  holes.forEach((hole) => { hole.disabled = true; });
  playButton.removeAttribute('aria-disabled');
  find('start-label').textContent = '再玩一局';
}

function tick(now) {
  const remaining = Math.max(0, roundLength - (now - round.started));
  clock.textContent = (Math.ceil(remaining / 100) / 10).toFixed(1);
  clock.setAttribute('aria-label', `剩余 ${Math.ceil(remaining / 1000)} 秒`);
  if (remaining === 0) {
    finishRound();
    return;
  }
  window.requestAnimationFrame(tick);
}

playButton.addEventListener('click', () => {
  if (round) return;
  round = { started: performance.now(), score: 0, nextMove: null };
  setScore(0);
  gameStatus.textContent = '找到邢学辉出现的格子！';
  playButton.setAttribute('aria-disabled', 'true');
  find('start-label').textContent = '游戏进行中';
  holes.forEach((hole) => { hole.disabled = false; });
  moveTarget();
  window.requestAnimationFrame(tick);
});

function hit(index) {
  if (!round || index !== active || performance.now() - round.started >= roundLength) return;
  round.score += 1;
  setScore(round.score);
  if (round.score > best) {
    best = round.score;
    bestLabel.textContent = best;
    try { localStorage.setItem(bestKey, best); } catch { /* Keep the in-memory record. */ }
  }
  const hole = holes[index];
  hole.classList.add('hit');
  window.setTimeout(() => hole.classList.remove('hit'), 140);
  clearTimeout(round.nextMove);
  moveTarget();
}

holes.forEach((hole, index) => hole.addEventListener('click', () => hit(index)));
document.addEventListener('keydown', (event) => {
  if (!round || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.('textarea, input, select, [contenteditable="true"]')) return;
  if (/^[1-9]$/.test(event.key)) {
    event.preventDefault();
    hit(Number(event.key) - 1);
  }
});

const identity = find('identity');
const refresh = find('refresh');
const list = find('messages');
const listStatus = find('comments-state');
const form = find('comment-form');
const field = find('message');
const post = find('post');
const postStatus = find('post-status');
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
const publishedApi = document.querySelector('meta[name="comments-api"]')?.content;
const apiBase = new URL(publishedApi || './api/', document.baseURI);
const tokenKey = 'dango-challenge.comment-session';
let visitor = null;
let posting = false;
let sessionToken = '';
if (publishedApi) {
  try { sessionToken = localStorage.getItem(tokenKey) || ''; } catch { /* Use memory for this visit. */ }
}

async function request(endpoint, options = {}) {
  const headers = new Headers(options.headers);
  if (publishedApi && sessionToken && options.method === 'POST') {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }
  let response;
  try {
    response = await fetch(new URL(endpoint, apiBase), {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
      ...options,
      headers,
    });
  } catch {
    throw new Error('连接失败，请稍后重试。');
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || '连接失败，请稍后重试。');
    error.status = response.status;
    throw error;
  }
  return data;
}

function updateForm() {
  find('count').textContent = `${field.value.length} / 280`;
  post.disabled = posting || !visitor || !field.value.trim();
  post.textContent = posting ? '发布中…' : '发布留言';
}

async function connect() {
  try {
    visitor = await request('session', { method: 'POST' });
    if (publishedApi && visitor.token) {
      sessionToken = visitor.token;
      try { localStorage.setItem(tokenKey, sessionToken); } catch { /* Keep the in-memory session. */ }
    }
    identity.textContent = visitor.name;
    identity.parentElement.dataset.state = 'ready';
  } catch {
    visitor = null;
    identity.textContent = '身份未连接';
    identity.parentElement.dataset.state = 'error';
    postStatus.textContent = '匿名登录失败，可以用留言板的刷新按钮重试。';
  }
  updateForm();
}

function showMessages(messages) {
  const rows = messages.map((message) => {
    const item = document.createElement('li');
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    const name = document.createElement('strong');
    name.textContent = message.name;
    const date = document.createElement('time');
    date.dateTime = new Date(message.created).toISOString();
    date.textContent = dateFormat.format(new Date(message.created));
    const content = document.createElement('p');
    content.textContent = message.text;
    meta.append(name, date);
    item.append(meta, content);
    return item;
  });
  list.replaceChildren(...rows);
  list.hidden = rows.length === 0;
  listStatus.classList.remove('notice');
  listStatus.hidden = rows.length > 0;
  if (!rows.length) listStatus.textContent = '还没有留言。玩一局，留下一条战报吧。';
}

async function loadMessages() {
  if (refresh.disabled) return;
  refresh.disabled = true;
  listStatus.hidden = false;
  listStatus.classList.toggle('notice', !list.hidden);
  listStatus.textContent = '正在读取留言…';
  try {
    const { messages } = await request('comments');
    showMessages(messages);
  } catch {
    listStatus.textContent = '读取失败，请点击刷新重试。';
  } finally {
    refresh.disabled = false;
  }
}

refresh.addEventListener('click', () => {
  if (!visitor) {
    postStatus.textContent = '';
    void connect();
  }
  void loadMessages();
});
field.addEventListener('input', updateForm);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = field.value.trim();
  if (posting || !visitor || !text) return;
  posting = true;
  field.readOnly = true;
  postStatus.textContent = '';
  updateForm();
  try {
    await request('comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    field.value = '';
    postStatus.textContent = '留言已发布。';
    await loadMessages();
  } catch (error) {
    postStatus.textContent = error instanceof SyntaxError ? '发布未完成，请重试。' : error.message;
    if (error.status === 401) {
      visitor = null;
      identity.textContent = '身份已失效';
      identity.parentElement.dataset.state = 'error';
    }
  } finally {
    posting = false;
    field.readOnly = false;
    updateForm();
  }
});

void connect();
void loadMessages();
