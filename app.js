/* JSONLAB — no framework, no build step. */

(() => {
  const TOOLS = {
    format: {
      path: '/',
      title: 'JSON Formatter — JSONLAB',
      description: 'Format, minify and explore JSON in your browser. Nothing is uploaded.',
      views: true,
      indent: true,
      formatButton: true,
      empty: 'Nothing to format yet',
    },
    query: {
      path: '/query/',
      title: 'JSON Query — JSONLAB',
      description: 'Read any value from a JSON document with a simple path like user.tags[0].',
      views: true,
      indent: true,
      formatButton: false,
      pathInput: true,
      empty: 'Nothing to query yet',
    },
    typescript: {
      path: '/typescript/',
      title: 'JSON to TypeScript — JSONLAB',
      description: 'Turn a JSON response into typed TypeScript interfaces, generated in your browser.',
      views: false,
      indent: false,
      formatButton: false,
      empty: 'Nothing to convert yet',
    },
    schema: {
      path: '/schema/',
      title: 'JSON to JSON Schema — JSONLAB',
      description: 'Generate a draft-07 JSON Schema from any JSON document, locally.',
      views: true,
      indent: true,
      formatButton: false,
      empty: 'Nothing to convert yet',
    },
    diff: {
      path: '/diff/',
      title: 'JSON Diff — JSONLAB',
      description: 'Compare two JSON documents and spot changed, added and removed lines locally.',
      views: false,
      indent: false,
      formatButton: false,
      dualInput: true,
      empty: 'Nothing to compare yet',
    },
  };
  const ORDER = ['format', 'query', 'typescript', 'schema', 'diff'];

  const src = document.getElementById('src');
  const srcB = document.getElementById('src-b');
  const paneB = document.getElementById('pane-b');
  const out = document.getElementById('out');
  const indentSelect = document.getElementById('indent');
  const status = document.getElementById('status');
  const statusText = document.getElementById('status-text');
  const srcMeta = document.getElementById('src-meta');
  const outMeta = document.getElementById('out-meta');
  const copyButton = document.getElementById('copy');
  const formatButton = document.getElementById('format');
  const viewSeg = document.getElementById('view-seg');
  const indentWrap = document.getElementById('indent-wrap');
  const pathWrap = document.getElementById('path-wrap');
  const pathInput = document.getElementById('path');
  const findbar = document.getElementById('findbar');
  const findInput = document.getElementById('find');
  const findCount = document.getElementById('find-count');
  const findOpen = document.getElementById('find-open');
  const historyOpen = document.getElementById('history-open');
  const historyCount = document.getElementById('history-count');
  const historyModal = document.getElementById('history');
  const historyList = document.getElementById('history-list');
  const historyClose = document.getElementById('history-close');
  const historyClear = document.getElementById('history-clear');
  const tabs = Array.from(document.querySelectorAll('.seg__item'));
  const navLinks = Array.from(document.querySelectorAll('.tool'));

  const MAX_LINES = 4000;
  const MAX_TREE_NODES = 1200;

  const state = {
    tool: 'format',
    text: '',
    value: undefined,
    valid: false,
    mode: 'pretty',
    error: '',
  };

  const sample = {
    project: 'JSONLAB',
    version: '1.0.0',
    private: true,
    tags: ['json', 'formatter', 'tree'],
    limits: { maxLines: 4000, maxDepth: 32 },
    author: { name: 'FreeToolBox', url: 'https://tryfreetoolbox.com' },
    enabled: true,
    score: 4.75,
    notes: null,
  };

  /* ---------- helpers ---------- */

  const escapeHtml = (value) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const bytesOf = (text) => new TextEncoder().encode(text).length;

  const gapChar = () => indentSelect.value === 'tab' ? '\t' : Number(indentSelect.value);

  const pretty = (value) => JSON.stringify(value, null, gapChar());

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const formatBytes = (n) => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  };

  const setStatus = (text, tone) => {
    statusText.textContent = text;
    statusText.title = text;
    status.dataset.tone = tone;
  };

  /* ---------- syntax colour ---------- */

  const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],])/g;

  function paint(line) {
    let html = '';
    let last = 0;
    let match;

    TOKEN.lastIndex = 0;
    while ((match = TOKEN.exec(line)) !== null) {
      if (match.index > last) html += escapeHtml(line.slice(last, match.index));

      if (match[1]) {
        html += `<span class="${match[2] ? 't-key' : 't-str'}">${escapeHtml(match[1])}</span>`;
        if (match[2]) html += `<span class="t-punc">${escapeHtml(match[2])}</span>`;
      } else if (match[3]) {
        html += `<span class="t-num">${escapeHtml(match[3])}</span>`;
      } else if (match[4]) {
        html += `<span class="t-lit">${match[4]}</span>`;
      } else {
        html += `<span class="t-punc">${escapeHtml(match[5])}</span>`;
      }
      last = TOKEN.lastIndex;
    }

    html += escapeHtml(line.slice(last));
    return html || ' ';
  }

  /* ---------- renderers ---------- */

  function renderCode(text, truncated) {
    const lines = text.split('\n');
    const shown = lines.slice(0, MAX_LINES);
    const width = String(shown.length).length;
    const rows = shown.map((line, index) =>
      `<div class="row"><span class="ln">${String(index + 1).padStart(width, ' ')}</span><span class="code">${paint(line)}</span></div>`
    );
    if (truncated) {
      rows.push(`<p class="out__hint">Showing the first ${MAX_LINES.toLocaleString()} lines. Copy still includes everything.</p>`);
    }
    out.innerHTML = rows.join('');
  }

  const isContainer = (value) => value !== null && typeof value === 'object';

  const leafValue = (value) => {
    if (typeof value === 'string') return `<span class="t-str">${escapeHtml(JSON.stringify(value))}</span>`;
    if (typeof value === 'number') return `<span class="t-num">${value}</span>`;
    if (typeof value === 'boolean') return `<span class="t-lit">${value}</span>`;
    return '<span class="t-lit">null</span>';
  };

  function renderTree(value) {
    let budget = MAX_TREE_NODES;

    const build = (node, label, depth) => {
      budget -= 1;

      if (!isContainer(node) || budget < 0) {
        const row = document.createElement('div');
        row.style.paddingLeft = `${depth * 12}px`;
        row.innerHTML = (label === null ? '' : `<span class="t-key">${escapeHtml(label)}</span><span class="t-punc">: </span>`) + leafValue(node);
        return row;
      }

      const list = Array.isArray(node);
      const entries = list ? node.map((item, index) => [String(index), item]) : Object.entries(node);
      const details = document.createElement('details');
      details.open = depth < 3;

      const summary = document.createElement('summary');
      summary.innerHTML = (label === null ? '' : `<span class="t-key">${escapeHtml(label)}</span><span class="t-punc">: </span>`)
        + `<span class="t-punc">${list ? '[' : '{'}</span>`
        + `<span class="tcount">${plural(entries.length, list ? 'item' : 'key')}</span>`
        + `<span class="t-punc">${list ? ']' : '}'}</span>`;
      details.appendChild(summary);

      const inner = document.createElement('div');
      entries.forEach(([key, child]) => {
        inner.appendChild(build(child, list ? key : JSON.stringify(key), depth + 1));
      });
      details.appendChild(inner);
      return details;
    };

    const tree = document.createElement('div');
    tree.className = 'tree';
    tree.appendChild(build(value, null, 0));
    out.innerHTML = '';
    out.appendChild(tree);

    if (budget < 0) {
      const note = document.createElement('p');
      note.className = 'out__hint';
      note.textContent = 'Tree limited to 1,200 nodes. Formatted view still shows everything.';
      out.appendChild(note);
    }
  }

  function emptyState() {
    const typed = state.text.trim().length > 0;
    out.innerHTML = `
      <div class="empty">
        <span class="empty__glyph" aria-hidden="true">{&nbsp;}</span>
        <p class="empty__title">${typed ? 'That JSON has a problem' : TOOLS[state.tool].empty}</p>
        <p class="empty__text">${typed
          ? 'The input could not be parsed. Fix the JSON below to see the result.'
          : 'Paste JSON in the input and the result appears here instantly.'}</p>
        ${typed && state.error ? `<code class="empty__error">${escapeHtml(state.error)}</code>` : ''}
        <button class="btn btn--ghost" type="button" data-action="sample">
          ${typed ? 'Start over with a sample' : 'Load a sample'}
        </button>
      </div>`;
    outMeta.textContent = '';
  }

  /* ---------- generators ---------- */

  const pascal = (text) => {
    const cleaned = String(text).replace(/[^a-zA-Z0-9]+(.)?/g, (_, ch) => ch ? ch.toUpperCase() : '');
    const name = cleaned.replace(/^./, (ch) => ch.toUpperCase());
    return /^[0-9]/.test(name) ? `T${name}` : (name || 'Item');
  };

  const singular = (text) => {
    const name = pascal(text);
    if (/ies$/.test(name)) return name.replace(/ies$/, 'y');
    if (/ss$/.test(name)) return name;
    return name.replace(/s$/, '') || 'Item';
  };

  function toTypeScript(value) {
    const nodes = [];
    const used = new Map();

    const unique = (base) => {
      if (!used.has(base)) { used.set(base, 1); return base; }
      let n = used.get(base) + 1;
      while (used.has(`${base}${n}`)) n += 1;
      used.set(base, n);
      used.set(`${base}${n}`, 1);
      return `${base}${n}`;
    };

    const walk = (name, node) => {
      if (node === null) return 'null';
      if (Array.isArray(node)) {
        if (!node.length) return 'unknown[]';
        const types = [...new Set(node.map((item) => walk(singular(name), item)))];
        return types.length === 1 ? `${types[0]}[]` : `(${types.join(' | ')})[]`;
      }
      if (typeof node === 'object') return objectType(name, node);
      if (typeof node === 'string') return 'string';
      if (typeof node === 'number') return 'number';
      if (typeof node === 'boolean') return 'boolean';
      return 'unknown';
    };

    const objectType = (name, node) => {
      const record = { name: unique(pascal(name)), text: '' };
      nodes.push(record);

      const body = Object.entries(node).map(([key, child]) => {
        const safe = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
        return `  ${safe}: ${walk(key, child)};`;
      }).join('\n');

      record.text = `export interface ${record.name} {\n${body}\n}`;
      return record.name;
    };

    const root = walk('Root', value);
    const blocks = nodes.map((node) => node.text);
    if (!nodes.length) blocks.push(`export type Root = ${root};`);
    return blocks.join('\n\n');
  }

  function toSchema(value) {
    const build = (node) => {
      if (node === null) return { type: 'null' };
      if (Array.isArray(node)) {
        return { type: 'array', items: node.length ? build(node[0]) : {} };
      }
      if (typeof node === 'object') {
        const properties = {};
        const required = [];
        Object.entries(node).forEach(([key, child]) => {
          properties[key] = build(child);
          if (child !== null) required.push(key);
        });
        const schema = { type: 'object', properties };
        if (required.length) schema.required = required;
        return schema;
      }
      if (typeof node === 'string') return { type: 'string' };
      if (typeof node === 'number') return Number.isInteger(node) ? { type: 'integer' } : { type: 'number' };
      if (typeof node === 'boolean') return { type: 'boolean' };
      return {};
    };

    return { $schema: 'http://json-schema.org/draft-07/schema#', ...build(value) };
  }

  function readPath(value, raw) {
    const segments = [];
    for (const chunk of raw.trim().split('.')) {
      const match = chunk.match(/^([^[\]]*)((?:\[\d+\])*)$/);
      if (!match) return { ok: false, error: 'Use a path like user.tags[0]' };
      if (match[1]) segments.push({ key: match[1] });
      const indices = match[2].match(/\[(\d+)\]/g) || [];
      indices.forEach((piece) => segments.push({ index: Number(piece.slice(1, -1)) }));
    }
    if (!segments.length) return { ok: false, empty: true };

    let current = value;
    for (const segment of segments) {
      if ('key' in segment) {
        if (current === null || typeof current !== 'object' || !(segment.key in current)) {
          return { ok: false, error: `Missing key "${segment.key}"` };
        }
        current = current[segment.key];
      } else {
        if (!Array.isArray(current) || segment.index >= current.length) {
          return { ok: false, error: `Missing index [${segment.index}]` };
        }
        current = current[segment.index];
      }
    }
    return { ok: true, value: current };
  }

  /* ---------- output ---------- */

  function setOut(text, label) {
    renderCode(text, text.split('\n').length > MAX_LINES);
    outMeta.textContent = `${label} · ${formatBytes(bytesOf(text))}`;
  }

  function renderJsonValue(value, label) {
    if (state.mode === 'tree') {
      renderTree(value);
      outMeta.textContent = `Tree · ${formatBytes(bytesOf(pretty(value)))}`;
      return;
    }
    const text = state.mode === 'min' ? JSON.stringify(value) : pretty(value);
    setOut(text, state.mode === 'min' ? 'Minified' : label);
  }

  function paintResult() {
    if (state.tool === 'diff') {
      renderDiff();
      return;
    }

    if (!state.valid) {
      emptyState();
      return;
    }

    if (state.tool === 'format') {
      renderJsonValue(state.value, 'Formatted');
      return;
    }

    if (state.tool === 'query') {
      const raw = pathInput.value;
      if (!raw.trim()) {
        out.innerHTML = `<p class="out__hint">Type a path above, for example <b>author.name</b> or <b>tags[0]</b>.</p>`;
        outMeta.textContent = '';
        return;
      }
      const result = readPath(state.value, raw);
      if (!result.ok) {
        if (result.empty) {
          out.innerHTML = `<p class="out__hint">Type a path above to read a value.</p>`;
          outMeta.textContent = '';
        } else {
          out.innerHTML = `<p class="out__hint">${escapeHtml(result.error)}</p>`;
          outMeta.textContent = 'Not found';
        }
        return;
      }
      renderJsonValue(result.value, 'Match');
      return;
    }

    if (state.tool === 'typescript') {
      setOut(toTypeScript(state.value), 'TypeScript');
      return;
    }

    if (state.tool === 'schema') {
      renderJsonValue(toSchema(state.value), 'Schema');
    }

  }

  function renderDiff() {
    const rawA = src.value;
    const rawB = srcB.value;

    if (!rawA.trim() && !rawB.trim()) {
      out.innerHTML = `<div class="empty"><span class="empty__glyph" aria-hidden="true">±</span><p class="empty__title">Nothing to compare yet</p><p class="empty__text">Paste the original in A and the changed JSON in B.</p></div>`;
      outMeta.textContent = '';
      return;
    }

    let aLines = rawA ? prettySafe(rawA) : '';
    let bLines = rawB ? prettySafe(rawB) : '';

    if (aLines === null || bLines === null) {
      const bad = aLines === null ? 'Original A' : 'Changed B';
      out.innerHTML = `<p class="out__hint">${escapeHtml(bad)} is not valid JSON yet.</p>`;
      outMeta.textContent = 'Invalid JSON';
      return;
    }

    aLines = aLines.split('\n');
    bLines = bLines.split('\n');

    const lcs = diffLcs(aLines, bLines);
    const rows = [];
    let lnA = 0;
    let lnB = 0;
    let added = 0;
    let removed = 0;

    lcs.forEach((line) => {
      const ai = aLines.indexOf(line, lnA);
      const bi = bLines.indexOf(line, lnB);

      while (lnA < ai) {
        rows.push({ type: 'del', n: lnA + 1, text: aLines[lnA] });
        removed += 1;
        lnA += 1;
      }
      while (lnB < bi) {
        rows.push({ type: 'add', n: lnB + 1, text: bLines[lnB] });
        added += 1;
        lnB += 1;
      }

      rows.push({ type: 'same', nA: lnA + 1, nB: lnB + 1, text: line });
      lnA += 1;
      lnB += 1;
    });

    while (lnA < aLines.length) {
      rows.push({ type: 'del', n: lnA + 1, text: aLines[lnA] });
      removed += 1;
      lnA += 1;
    }
    while (lnB < bLines.length) {
      rows.push({ type: 'add', n: lnB + 1, text: bLines[lnB] });
      added += 1;
      lnB += 1;
    }

    out.innerHTML = rows.slice(0, MAX_LINES).map((row) => {
      const n = row.type === 'same' ? `${row.nA}/${row.nB}` : String(row.n);
      const sign = row.type === 'del' ? '−' : row.type === 'add' ? '+' : '';
      return `<div class="drow drow--${row.type}"><span class="dln">${n}</span><span class="dsign">${sign}</span><span class="dcode">${paint(row.text)}</span></div>`;
    }).join('');

    outMeta.textContent = added || removed ? `${added} added · ${removed} removed` : 'No differences';
  }

  function prettySafe(raw) {
    try {
      return JSON.stringify(JSON.parse(raw), null, gapChar());
    } catch {
      return null;
    }
  }

  function diffLcs(a, b) {
    const rows = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        rows[i][j] = a[i] === b[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
      }
    }
    const result = [];
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        result.push(a[i]); i += 1; j += 1;
      } else if (rows[i + 1][j] >= rows[i][j + 1]) {
        i += 1;
      } else {
        j += 1;
      }
    }
    return result;
  }

  function render() {
    paintResult();
    if (!findbar.hidden) runSearch();
  }

  /* ---------- find in result ---------- */

  let hits = [];
  let hitIndex = 0;

  function updateFindCount() {
    findCount.textContent = `${hits.length ? hitIndex + 1 : 0} / ${hits.length}`;
    findCount.dataset.tone = hits.length || !findInput.value.trim() ? 'ok' : 'none';
  }

  function clearHits() {
    out.querySelectorAll('mark.hit').forEach((mark) => {
      const parent = mark.parentNode;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    hits = [];
    hitIndex = 0;
  }

  function revealHit() {
    const current = hits[hitIndex];
    hits.forEach((mark) => mark.classList.toggle('is-on', mark === current));
    if (!current) return;

    for (let node = current.parentElement; node && node !== out; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true;
    }

    const box = out.getBoundingClientRect();
    const rect = current.getBoundingClientRect();
    if (rect.top < box.top + 6 || rect.bottom > box.bottom - 6) {
      out.scrollTop += rect.top - box.top - box.height / 2;
    }
  }

  function runSearch() {
    clearHits();
    const needle = findInput.value.trim();
    if (!state.valid || !needle) {
      updateFindCount();
      return;
    }

    const nodes = [];
    const walker = document.createTreeWalker(out, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        if (node.parentElement.closest('.ln, .out__hint, .empty')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walker.nextNode()) nodes.push(walker.currentNode);

    const lowerNeedle = needle.toLowerCase();
    nodes.forEach((node) => {
      const text = node.nodeValue;
      const lower = text.toLowerCase();
      let from = 0;
      let at = lower.indexOf(lowerNeedle, from);
      if (at === -1) return;

      const frag = document.createDocumentFragment();
      while (at !== -1) {
        if (at > from) frag.appendChild(document.createTextNode(text.slice(from, at)));
        const mark = document.createElement('mark');
        mark.className = 'hit';
        mark.textContent = text.slice(at, at + lowerNeedle.length);
        frag.appendChild(mark);
        hits.push(mark);
        from = at + lowerNeedle.length;
        at = lower.indexOf(lowerNeedle, from);
      }
      if (from < text.length) frag.appendChild(document.createTextNode(text.slice(from)));
      node.parentNode.replaceChild(frag, node);
    });

    hitIndex = 0;
    updateFindCount();
    revealHit();
  }

  function stepHit(delta) {
    if (!hits.length) return;
    hitIndex = (hitIndex + delta + hits.length) % hits.length;
    updateFindCount();
    revealHit();
  }

  function openFind() {
    findbar.hidden = false;
    findOpen.classList.add('is-on');
    findInput.focus();
    findInput.select();
    if (findInput.value.trim()) runSearch();
  }

  function closeFind() {
    clearHits();
    updateFindCount();
    findbar.hidden = true;
    findOpen.classList.remove('is-on');
    findInput.value = '';
    out.scrollTop = 0;
  }

  function update(scrollTop, fresh) {
    state.text = src.value;
    const trimmed = state.text.trim();

    srcMeta.textContent = trimmed
      ? `${plural(state.text.split('\n').length, 'line')} · ${formatBytes(bytesOf(state.text))}`
      : 'empty';

    if (!trimmed) {
      state.valid = false;
      state.value = undefined;
      state.error = '';
      setStatus('Waiting for input', 'idle');
      if (state.tool === 'diff') render();
      else render();
      return;
    }

    try {
      state.value = JSON.parse(state.text);
      state.valid = true;
      state.error = '';
      if (state.tool === 'diff') {
        try {
          JSON.parse(srcB.value);
          setStatus('Both documents valid', 'ok');
        } catch (error) {
          setStatus(srcB.value.trim() ? 'Document B is invalid' : 'Waiting for document B', srcB.value.trim() ? 'bad' : 'idle');
        }
      } else {
        setStatus('Valid JSON', 'ok');
        scheduleHistory(fresh);
      }
    } catch (error) {
      state.valid = false;
      state.value = undefined;
      state.error = error.message.replace(/^JSON\.parse: /, '');
      setStatus(state.error, 'bad');
    }

    render();
    if (scrollTop) out.scrollTop = 0;
  }

  /* ---------- local history ---------- */

  const HISTORY_KEY = 'jsonlab.history.v1';
  const HISTORY_MAX = 20;
  const HISTORY_MAX_CHARS = 200000;
  const SESSION_MERGE_MS = 5 * 60 * 1000;

  let history = readHistory();
  let clearArmed = 0;

  function readHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter((item) => item && typeof item.text === 'string').slice(0, HISTORY_MAX);
    } catch {
      return [];
    }
  }

  function writeHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      /* private mode or full quota — history is best effort */
    }
  }

  const shortValue = (value) => {
    if (value === null) return 'null';
    if (Array.isArray(value)) return `[${value.length}]`;
    if (typeof value === 'object') return '{…}';
    if (typeof value === 'string') {
      const quoted = JSON.stringify(value);
      return quoted.length > 20 ? `${quoted.slice(0, 18)}…"` : quoted;
    }
    return String(value);
  };

  const describeValue = (value) => {
    if (Array.isArray(value)) {
      if (!value.length) return '[ ]';
      return `[ ${plural(value.length, 'item')} · ${shortValue(value[0])} ]`;
    }
    if (value && typeof value === 'object') {
      const keys = Object.keys(value);
      if (!keys.length) return '{ }';
      const parts = keys.slice(0, 2).map((key) => `${key}: ${shortValue(value[key])}`);
      return `{ ${parts.join(', ')}${keys.length > 2 ? `, +${keys.length - 2}` : ''} }`;
    }
    return shortValue(value);
  };

  function updateHistoryCount() {
    historyCount.textContent = String(history.length);
    historyCount.hidden = history.length === 0;
  }

  function timeAgo(ts) {
    const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (sec < 45) return 'just now';
    if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min ago`;
    if (sec < 86400) return `${Math.round(sec / 3600)} h ago`;
    const days = Math.round(sec / 86400);
    if (days < 7) return `${days} d ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  const isSampleText = (text) => text === JSON.stringify(sample, null, 2);

  function remember(text, value, fresh) {
    if (!text || text.length > HISTORY_MAX_CHARS || isSampleText(text)) return;

    const label = describeValue(value);
    const lines = text.split('\n').length;
    const last = history[0];

    if (!fresh && last && last.label === label && Date.now() - last.t < SESSION_MERGE_MS) {
      Object.assign(last, { text, size: bytesOf(text), lines, t: Date.now() });
      writeHistory();
      updateHistoryCount();
      return;
    }

    history = history.filter((item) => item.text !== text);
    history.unshift({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      t: Date.now(),
      text,
      size: bytesOf(text),
      lines,
      label,
    });
    history = history.slice(0, HISTORY_MAX);
    writeHistory();
    updateHistoryCount();
  }

  let historyTimer = 0;
  let historyFresh = false;

  function scheduleHistory(fresh) {
    historyFresh = Boolean(fresh);
    window.clearTimeout(historyTimer);
    historyTimer = window.setTimeout(() => {
      if (state.valid) remember(state.text, state.value, historyFresh);
    }, 900);
  }

  function renderHistory() {
    if (!history.length) {
      historyList.innerHTML = '<li class="hist__empty">Nothing saved yet.<br>Any document that parses is added here automatically.</li>';
      return;
    }

    historyList.innerHTML = history.map((item) => `
      <li class="hist__item">
        <button class="hist__open" type="button" data-history-open="${item.id}">
          <span class="hist__shape">${escapeHtml(item.label || 'Document')}</span>
          <span class="hist__meta">${plural(item.lines || 1, 'line')} · ${formatBytes(item.size)} · ${timeAgo(item.t)}</span>
        </button>
        <button class="hist__del" type="button" data-history-del="${item.id}" aria-label="Remove from history">✕</button>
      </li>`).join('');
  }

  function openHistory() {
    renderHistory();
    historyModal.hidden = false;
    historyOpen.setAttribute('aria-expanded', 'true');
    document.body.classList.add('is-locked');
    historyClose.focus();
  }

  function closeHistory() {
    historyModal.hidden = true;
    historyOpen.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('is-locked');
    clearArmed = 0;
    historyClear.textContent = 'Clear all';
  }

  function restoreHistory(id) {
    const item = history.find((entry) => entry.id === id);
    if (!item) return;
    src.value = item.text;
    update(true, true);
    closeHistory();
    src.focus();
    src.setSelectionRange(0, 0);
    src.scrollTop = 0;
  }

  historyOpen.addEventListener('click', () => {
    if (historyModal.hidden) openHistory();
    else closeHistory();
  });

  historyClose.addEventListener('click', closeHistory);
  historyModal.querySelector('[data-history-close]').addEventListener('click', closeHistory);

  historyList.addEventListener('click', (event) => {
    const open = event.target.closest('[data-history-open]');
    if (open) {
      restoreHistory(open.dataset.historyOpen);
      return;
    }
    const remove = event.target.closest('[data-history-del]');
    if (remove) {
      history = history.filter((item) => item.id !== remove.dataset.historyDel);
      writeHistory();
      updateHistoryCount();
      renderHistory();
    }
  });

  historyClear.addEventListener('click', () => {
    if (!history.length) return;
    if (clearArmed && Date.now() - clearArmed < 3000) {
      history = [];
      writeHistory();
      updateHistoryCount();
      renderHistory();
      closeHistory();
      return;
    }
    clearArmed = Date.now();
    historyClear.textContent = 'Sure?';
    window.setTimeout(() => {
      if (Date.now() - clearArmed >= 3000) {
        clearArmed = 0;
        historyClear.textContent = 'Clear all';
      }
    }, 3100);
  });

  /* ---------- tools ---------- */

  function toolFromPath(pathname) {
    const clean = (value) => value.replace(/\/+$/, '');
    const found = ORDER.find((id) => clean(TOOLS[id].path) === clean(pathname));
    return found || 'format';
  }

  function setTool(id, push) {
    if (!TOOLS[id]) return;
    state.tool = id;
    document.body.dataset.tool = id;

    navLinks.forEach((link) => {
      const on = link.dataset.tool === id;
      link.classList.toggle('is-on', on);
      if (on) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    viewSeg.hidden = !TOOLS[id].views;
    indentWrap.hidden = !TOOLS[id].indent;
    pathWrap.hidden = !TOOLS[id].pathInput;
    formatButton.hidden = !TOOLS[id].formatButton;
    paneB.hidden = !TOOLS[id].dualInput;
    if (TOOLS[id].dualInput) {
      document.querySelector('.card--in').classList.add('is-dual');
      src.placeholder = 'Paste the original JSON here';
    } else {
      document.querySelector('.card--in').classList.remove('is-dual');
    }

    document.title = TOOLS[id].title;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', TOOLS[id].description);

    if (push && window.location.pathname !== TOOLS[id].path) {
      window.history.pushState({ tool: id }, '', TOOLS[id].path);
    }

    render();
  }

  navLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      setTool(link.dataset.tool, true);
    });
  });

  window.addEventListener('popstate', () => setTool(toolFromPath(window.location.pathname), false));

  /* ---------- events ---------- */

  let timer = 0;
  src.addEventListener('input', (event) => {
    const fresh = /^insertFrom(Paste|Drop)$/.test(event.inputType || '');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (state.tool === 'diff') render();
      else update(false, fresh);
    }, 160);
  });

  srcB.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (state.tool === 'diff') {
        try {
          JSON.parse(src.value);
          try {
            JSON.parse(srcB.value);
            setStatus('Both documents valid', 'ok');
          } catch {
            setStatus(srcB.value.trim() ? 'Document B is invalid' : 'Waiting for document B', srcB.value.trim() ? 'bad' : 'idle');
          }
        } catch {
          setStatus(src.value.trim() ? 'Document A is invalid' : 'Waiting for document A', src.value.trim() ? 'bad' : 'idle');
        }
        render();
      }
    }, 160);
  });

  indentSelect.addEventListener('change', () => update(false));

  pathInput.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { if (state.valid) render(); }, 140);
  });

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      state.mode = tab.dataset.mode;
      tabs.forEach((item) => {
        const on = item === tab;
        item.classList.toggle('is-on', on);
        item.setAttribute('aria-selected', String(on));
      });
      if (state.valid) render();
    });
  });

  formatButton.addEventListener('click', () => {
    update(true);
    out.scrollTop = 0;
  });

  const loadSample = () => {
    if (state.tool === 'diff') {
      src.value = JSON.stringify({ project: 'JSONLAB', version: '1.0.0', enabled: true, tags: ['json', 'formatter'] }, null, 2);
      srcB.value = JSON.stringify({ project: 'JSONLAB', version: '1.1.0', enabled: true, tags: ['json', 'diff'], score: 4.75 }, null, 2);
      update(false, true);
      render();
      src.focus();
      src.scrollTop = 0;
      return;
    }
    src.value = JSON.stringify(sample, null, 2);
    update(true, true);
    if (state.tool === 'query' && !pathInput.value) pathInput.value = 'author.name';
    if (state.valid) render();
    src.focus();
    src.setSelectionRange(0, 0);
    src.scrollTop = 0;
  };

  document.getElementById('sample').addEventListener('click', loadSample);

  out.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="sample"]')) loadSample();
  });

  document.getElementById('clear').addEventListener('click', () => {
    src.value = '';
    update(false, true);
    src.focus();
  });

  const currentText = () => {
    if (state.tool === 'diff') {
      try {
        if (!src.value.trim() || !srcB.value.trim()) return '';
        JSON.parse(src.value);
        JSON.parse(srcB.value);
        return prettySafe(srcB.value);
      } catch {
        return '';
      }
    }
    if (!state.valid) return '';
    if (state.tool === 'format') {
      return state.mode === 'min' ? JSON.stringify(state.value) : pretty(state.value);
    }
    if (state.tool === 'typescript') return toTypeScript(state.value);
    if (state.tool === 'schema') {
      const schema = toSchema(state.value);
      return state.mode === 'min' ? JSON.stringify(schema) : pretty(schema);
    }
    if (state.tool === 'query') {
      const result = readPath(state.value, pathInput.value);
      if (!result.ok) return '';
      return state.mode === 'min' ? JSON.stringify(result.value) : pretty(result.value);
    }
    return '';
  };

  copyButton.addEventListener('click', async () => {
    const text = currentText();
    if (!text) {
      setStatus('Nothing to copy yet', 'bad');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      const original = copyButton.textContent;
      copyButton.textContent = 'Copied';
      setStatus('Copied to clipboard', 'ok');
      window.setTimeout(() => { copyButton.textContent = original; }, 1200);
    } catch {
      setStatus('Clipboard blocked by the browser', 'bad');
    }
  });

  findOpen.addEventListener('click', () => {
    if (findbar.hidden) openFind();
    else closeFind();
  });

  findbar.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      stepHit(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeFind();
      out.focus();
    }
  });

  document.getElementById('find-next').addEventListener('click', () => stepHit(1));
  document.getElementById('find-prev').addEventListener('click', () => stepHit(-1));
  document.getElementById('find-close').addEventListener('click', closeFind);

  let findTimer = 0;
  findInput.addEventListener('input', () => {
    window.clearTimeout(findTimer);
    findTimer = window.setTimeout(runSearch, 80);
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      openFind();
      return;
    }
    if (event.key === 'Escape' && !findbar.hidden) {
      event.preventDefault();
      closeFind();
      return;
    }
    if (event.key === 'Escape' && !historyModal.hidden) {
      event.preventDefault();
      closeHistory();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      update(true);
    }
  });

  setTool(toolFromPath(window.location.pathname), false);
  update(false);
  updateHistoryCount();
})();
