/* JSONLAB — no framework, no build step. */

(() => {
  const src = document.getElementById('src');
  const out = document.getElementById('out');
  const indentSelect = document.getElementById('indent');
  const status = document.getElementById('status');
  const statusText = document.getElementById('status-text');
  const srcMeta = document.getElementById('src-meta');
  const outMeta = document.getElementById('out-meta');
  const copyButton = document.getElementById('copy');
  const tabs = Array.from(document.querySelectorAll('.seg__item'));

  const MAX_LINES = 4000;
  const MAX_TREE_NODES = 1200;

  const state = {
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

  const gap = () => indentSelect.value === 'tab' ? '\t' : Number(indentSelect.value);

  const pretty = (value) => JSON.stringify(value, null, gap());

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

  /* ---------- state ---------- */

  function resultText() {
    if (!state.valid) return '';
    return state.mode === 'min' ? JSON.stringify(state.value) : pretty(state.value);
  }

  function emptyState() {
    const typed = state.text.trim().length > 0;
    out.innerHTML = `
      <div class="empty">
        <span class="empty__glyph" aria-hidden="true">{&nbsp;}</span>
        <p class="empty__title">${typed ? 'That JSON has a problem' : 'Nothing to format yet'}</p>
        <p class="empty__text">${typed
          ? 'The input could not be parsed. Fix the JSON below to see the formatted result.'
          : 'Paste JSON in the input and the formatted result appears here instantly.'}</p>
        ${typed && state.error ? `<code class="empty__error">${escapeHtml(state.error)}</code>` : ''}
        <button class="btn btn--ghost" type="button" data-action="sample">
          ${typed ? 'Start over with a sample' : 'Load a sample'}
        </button>
      </div>`;
    outMeta.textContent = '';
  }

  function render() {
    if (!state.valid) {
      emptyState();
      return;
    }

    if (state.mode === 'tree') {
      renderTree(state.value);
    } else {
      const text = state.mode === 'min' ? JSON.stringify(state.value) : pretty(state.value);
      renderCode(text, text.split('\n').length > MAX_LINES);
    }

    const text = resultText();
    outMeta.textContent = `${state.mode === 'min' ? 'Minified' : state.mode === 'tree' ? 'Tree' : 'Formatted'} · ${formatBytes(bytesOf(text))}`;
  }

  function update(scrollTop) {
    state.text = src.value;
    const trimmed = state.text.trim();

    srcMeta.textContent = trimmed ? plural(state.text.split('\n').length, 'line') : 'empty';

    if (!trimmed) {
      state.valid = false;
      state.value = undefined;
      state.error = '';
      setStatus('Waiting for input', 'idle');
      render();
      return;
    }

    try {
      state.value = JSON.parse(state.text);
      state.valid = true;
      state.error = '';
      setStatus('Valid JSON', 'ok');
    } catch (error) {
      state.valid = false;
      state.value = undefined;
      state.error = error.message.replace(/^JSON\.parse: /, '');
      setStatus(state.error, 'bad');
    }

    render();
    if (scrollTop) out.scrollTop = 0;
  }

  /* ---------- events ---------- */

  let timer = 0;
  src.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => update(false), 160);
  });

  indentSelect.addEventListener('change', () => update(false));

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

  document.getElementById('format').addEventListener('click', () => {
    update(true);
    out.scrollTop = 0;
  });

  const loadSample = () => {
    src.value = JSON.stringify(sample, null, 2);
    update(true);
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
    update(false);
    src.focus();
  });

  copyButton.addEventListener('click', async () => {
    const text = resultText();
    if (!text) {
      setStatus('Nothing to copy yet', 'bad');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      const original = copyButton.textContent;
      copyButton.textContent = 'Copied';
      setStatus(state.mode === 'min' ? 'Copied minified JSON' : 'Copied formatted JSON', 'ok');
      window.setTimeout(() => { copyButton.textContent = original; }, 1200);
    } catch {
      setStatus('Clipboard blocked by the browser', 'bad');
    }
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      update(true);
    }
  });

  update(false);
})();
