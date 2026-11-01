(function () {
  "use strict";
  // Rendering libraries are bundled beside this file, so rendering never waits
  // on a network request.
  const md = window.markdownit({html: false, linkify: true, typographer: true});
  const esc = md.utils.escapeHtml;
  mermaid.initialize({startOnLoad: false, securityLevel: "strict"});

  // Recognize only img tags while keeping arbitrary HTML disabled. Emit normal
  // image tokens so local resolution, offline policy, and source maps still apply.
  md.inline.ruler.before("html_inline", "html_image", (state, silent) => {
    const match = /^<img(?=[\s/>])((?:[^"'<>“”‘’]|"[^"]*"|'[^']*'|“[^”]*”|‘[^’]*’)*?)\s*\/?>/i.exec(state.src.slice(state.pos));
    if (!match) return false;
    const attrs = new Map();
    let remaining = match[1];
    while (remaining.trim()) {
      const attr = /^\s+([^\s"'<>/=“”‘’]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|“([^”]*)”|‘([^’]*)’|([^\s"'=<>`“”‘’]+)))?/.exec(remaining);
      if (!attr) return false;
      const name = attr[1].toLowerCase();
      if (!attrs.has(name)) attrs.set(name, md.utils.unescapeAll(attr.slice(2).find(value => value !== undefined) || ""));
      remaining = remaining.slice(attr[0].length);
    }
    if (!silent) {
      const token = state.push("image", "img", 0);
      const source = md.normalizeLink(attrs.get("src") || "");
      token.attrSet("src", md.validateLink(source) ? source : "#");
      token.attrSet("alt", attrs.get("alt") || "");
      if (attrs.has("title")) token.attrSet("title", attrs.get("title"));
      for (const name of ["width", "height"]) {
        const value = attrs.get(name);
        if (value && /^\d+(?:\.\d+)?%?$/.test(value)) token.attrSet(name, value);
      }
      token.children = [];
    }
    state.pos += match[0].length;
    return true;
  });

  function highlightedCode(source, language) {
    const resolved = hljs.getLanguage(language) ? language : "plaintext";
    return hljs.highlight(source, {language: resolved}).value;
  }

  function wrapHighlightedLines(html, firstLine) {
    const parts = html.split(/(<\/?span\b[^>]*>)/g), stack = [];
    const closeTags = () => stack.map(() => "</span>").reverse().join("");
    const openTags = () => stack.join("");
    let line = firstLine, output = `<span class="line" data-source-start="${line}" data-source-end="${line}">`;
    for (const part of parts) {
      if (part.startsWith("<span")) {
        stack.push(part);
        output += part;
      } else if (part === "</span>") {
        if (stack.length) stack.pop();
        output += part;
      } else {
        const chunks = part.split("\n");
        output += chunks[0];
        for (let index = 1; index < chunks.length; index++) {
          output += closeTags() + "\n</span>";
          line++;
          output += `<span class="line" data-source-start="${line}" data-source-end="${line}">` + openTags() + chunks[index];
        }
      }
    }
    return output + closeTags() + "</span>";
  }

  function sourceAttrs(token) {
    if (!token.map) return;
    token.attrSet("data-source-start", String(token.map[0] + 1));
    token.attrSet("data-source-end", String(Math.max(token.map[0] + 1, token.map[1])));
  }

  // markdown-it emits source maps on block tokens. Adding attributes to the
  // opening token preserves those maps through normal nested Markdown, tables,
  // links, and lists without a fragile HTML regex pass.
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.paragraph_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.blockquote_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.bullet_list_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.ordered_list_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.list_item_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.table_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.hr = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.tr_open = (tokens, idx, options, env, self) => { sourceAttrs(tokens[idx]); return self.renderToken(tokens, idx, options); };
  md.renderer.rules.code_block = (tokens, idx) => {
    const token = tokens[idx], start = token.map ? token.map[0] + 1 : 1, end = token.map ? Math.max(start, token.map[1]) : start;
    return `<pre data-source-start="${start}" data-source-end="${end}"><code>${esc(token.content)}</code></pre>\n`;
  };
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx], source = token.attrGet("src") || "";
    // Keep viewing offline: relative images in the document are allowed, but
    // remote images must never trigger an implicit WebKit network request.
    if (/^(https?:|\/\/)/i.test(source)) token.attrSet("src", "#");
    return self.renderToken(tokens, idx, options);
  };

  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx], language = token.info.trim().split(/\s+/)[0].toLowerCase();
    const start = token.map ? token.map[0] + 1 : 1, end = token.map ? Math.max(start, token.map[1]) : start;
    if (language === "mermaid") {
      return `<div class="mermaid" data-source-start="${start}" data-source-end="${end}" data-mermaid-source="${encodeURIComponent(token.content)}"></div>`;
    }
    if (language && hljs.getLanguage(language)) {
      return `<pre data-source-start="${start}" data-source-end="${end}"><code class="hljs language-${esc(language)}">${hljs.highlight(token.content, {language}).value}</code></pre>\n`;
    }
    const klass = language ? ` class="language-${esc(language)}"` : "";
    return `<pre data-source-start="${start}" data-source-end="${end}"><code${klass}>${esc(token.content)}</code></pre>\n`;
  };

  function renderMermaid(container, version) {
    const source = decodeURIComponent(container.dataset.mermaidSource || "");
    return mermaid.render(`quickmarkview-${Math.random().toString(36).slice(2)}`, source).then(result => {
      if (version !== window.quickMarkview.renderVersion) return;
      container.innerHTML = result.svg;
      if (result.bindFunctions) result.bindFunctions(container);
      makeMediaFocusable(container, "Mermaid diagram");
      return result;
    }).catch(error => {
      if (version !== window.quickMarkview.renderVersion) return;
      container.innerHTML = `<pre class="mermaid-error">Mermaid could not render this diagram: ${esc(error && error.message ? error.message : "unknown error")}</pre>`;
    });
  }

  function imageSources(tokens) {
    const sources = new Set();
    tokens.forEach(token => {
      if (token.type !== "inline" || !token.children) return;
      token.children.forEach(child => {
        if (child.type === "image" && child.attrGet("src")) sources.add(child.attrGet("src"));
      });
    });
    return Array.from(sources);
  }

  function nearest(node) {
    while (node && node.nodeType === 3) node = node.parentElement;
    return node && node.closest ? node.closest("[data-source-start]") : null;
  }

  const post = message => window.webkit.messageHandlers.quickMarkview.postMessage(message);

  function makeMediaFocusable(element, label) {
    element.tabIndex = 0;
    element.setAttribute("role", "button");
    element.setAttribute("aria-label", `Enlarge ${label}`);
    element.setAttribute("aria-haspopup", "dialog");
    if (!element.title) element.title = "Click to enlarge";
  }

  const mediaViewer = document.createElement("dialog");
  mediaViewer.id = "media-viewer";
  mediaViewer.setAttribute("aria-labelledby", "media-title");
  mediaViewer.innerHTML = `<div class="media-toolbar"><span id="media-title"></span><button type="button" data-media-action="out" aria-label="Zoom out">−</button><output id="media-scale" aria-label="Zoom level"></output><button type="button" data-media-action="in" aria-label="Zoom in">+</button><button type="button" data-media-action="fit">Fit</button><button type="button" data-media-action="close" autofocus>Close (Esc)</button></div><div id="media-viewport" tabindex="0" aria-label="Enlarged image; scroll to pan"><div id="media-frame"></div></div>`;
  document.body.appendChild(mediaViewer);
  const mediaViewport = mediaViewer.querySelector("#media-viewport");
  const mediaFrame = mediaViewer.querySelector("#media-frame");
  // Isolate cloned SVG IDs, markers, and Mermaid styles from the original.
  const mediaRoot = mediaFrame.attachShadow({mode: "open"});
  let mediaState = null;

  function sizeMedia(scale) {
    if (!mediaState) return;
    const previous = mediaState.scale || scale;
    const frame = mediaFrame.getBoundingClientRect(), viewport = mediaViewport.getBoundingClientRect();
    const centerX = (viewport.left + mediaViewport.clientWidth / 2 - frame.left) / previous;
    const centerY = (viewport.top + mediaViewport.clientHeight / 2 - frame.top) / previous;
    mediaState.scale = scale;
    mediaFrame.style.width = `${mediaState.width * scale}px`;
    mediaFrame.style.height = `${mediaState.height * scale}px`;
    mediaViewer.querySelector("#media-scale").textContent = `${Math.round(scale * 100)}%`;
    mediaViewer.querySelector('[data-media-action="out"]').disabled = scale <= mediaState.fit / 4;
    mediaViewer.querySelector('[data-media-action="in"]').disabled = scale >= Math.max(8, mediaState.fit * 4);
    const resized = mediaFrame.getBoundingClientRect();
    mediaViewport.scrollLeft += resized.left + centerX * scale - viewport.left - mediaViewport.clientWidth / 2;
    mediaViewport.scrollTop += resized.top + centerY * scale - viewport.top - mediaViewport.clientHeight / 2;
  }

  function fitMedia() {
    if (!mediaState) return;
    mediaState.fit = Math.max(0.01, Math.min((mediaViewport.clientWidth - 40) / mediaState.width,
      (mediaViewport.clientHeight - 40) / mediaState.height));
    sizeMedia(mediaState.fit);
    mediaViewport.scrollTo(0, 0);
  }

  function closeMedia() {
    if (mediaViewer.open) mediaViewer.close();
    const origin = mediaState && mediaState.origin;
    mediaState = null;
    mediaRoot.replaceChildren();
    if (origin && origin.isConnected) origin.focus({preventScroll: true});
  }

  function mediaAction(action) {
    if (action === "close") return closeMedia();
    if (!mediaState) return;
    if (action === "fit") return fitMedia();
    const factor = action === "in" ? 1.25 : 0.8;
    sizeMedia(Math.max(mediaState.fit / 4, Math.min(Math.max(8, mediaState.fit * 4), mediaState.scale * factor)));
  }

  function openMedia(origin) {
    if (editState) return false;
    const image = origin.matches("img"), source = image ? origin : origin.querySelector("svg");
    if (!source || (image && (!source.complete || !source.naturalWidth))) return false;
    const bounds = source.getBoundingClientRect(), box = !image && source.viewBox.baseVal;
    const width = image ? source.naturalWidth : box && box.width || bounds.width;
    const height = image ? source.naturalHeight : box && box.height || bounds.height;
    if (!(width > 0 && height > 0)) return false;
    const clone = source.cloneNode(true);
    for (const name of ["width", "height", "tabindex", "role", "aria-label", "aria-haspopup", "title"]) clone.removeAttribute(name);
    const style = document.createElement("style");
    style.textContent = ":host{display:block}img,svg{display:block;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;margin:0!important}";
    mediaRoot.replaceChildren(style, clone);
    mediaViewer.querySelector("#media-title").textContent = image ? source.alt || "Image" : "Mermaid diagram";
    mediaState = {origin, width, height, scale: 0, fit: 1};
    pending = "";
    mediaViewer.showModal();
    fitMedia();
    return true;
  }

  mediaViewer.addEventListener("cancel", event => { event.preventDefault(); closeMedia(); });
  mediaViewer.addEventListener("click", event => {
    const action = event.target.closest("[data-media-action]");
    if (action) mediaAction(action.dataset.mediaAction);
    else if (event.target === mediaViewer) {
      const rect = mediaViewer.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeMedia();
    }
  });
  window.addEventListener("resize", () => { if (mediaViewer.open) fitMedia(); });

  function lineRange(nodes) {
    nodes = nodes.map(nearest).filter(Boolean);
    if (!nodes.length) return null;
    return {lineStart: Math.min(...nodes.map(node => Number(node.dataset.sourceStart))), lineEnd: Math.max(...nodes.map(node => Number(node.dataset.sourceEnd)))};
  }

  function sendSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.toString().trim()) {
      post({type: "selectionCleared", revision: window.quickMarkview.currentRevision});
      return;
    }
    const range = lineRange([selection.anchorNode, selection.focusNode]);
    if (range) post({type: "selection", text: selection.toString(), ...range, revision: window.quickMarkview.currentRevision});
  }

  let stashRanges = [];
  function applyStashMarks() {
    document.querySelectorAll(".stashed").forEach(node => node.classList.remove("stashed"));
    document.querySelectorAll("#content [data-source-start]").forEach(node => {
      const start = Number(node.dataset.sourceStart), end = Number(node.dataset.sourceEnd);
      if (stashRanges.some(([first, last]) => first <= start && end <= last)) node.classList.add("stashed");
    });
  }

  // The DOM selection is the Vim cursor; #cursor only draws its focus end.
  // In V mode the selection spans whole rendered lines, so the cursor is kept apart.
  let mode = "", pending = "", saved = null, cursor = null, lineAnchor = null;
  let currentSource = "", editState = null;
  const ESC = "\x1b", TAB = "\t", controlFollow = "\x1d", controlBack = "\x1e";
  const controls = {f: "\x06", b: "\x02", "]": controlFollow, "}": controlFollow, "^": controlBack, "6": controlBack};

  function caret() {
    const selection = window.getSelection();
    return [selection.focusNode, selection.focusOffset];
  }

  function rememberSelection() {
    const selection = window.getSelection();
    if (selection.focusNode) saved = [selection.anchorNode, selection.anchorOffset, selection.focusNode, selection.focusOffset];
  }

  function restoreSelection() {
    if (!window.getSelection().focusNode && saved && saved[2].isConnected) window.getSelection().setBaseAndExtent(...saved);
  }

  function rectAt([node, offset]) {
    if (!node) return null;
    const range = document.createRange();
    range.setStart(node, offset);
    if (node.nodeType === 3 && offset < node.length) range.setEnd(node, offset + 1);
    const rect = range.getClientRects()[0];
    if (rect) return rect;
    return node.nodeType === 1 ? node.getBoundingClientRect() : null;
  }

  const cursorRect = () => {
    const point = mode === "V" ? cursor : caret();
    return point && nearest(point[0]) ? rectAt(point) : null;
  };

  function drawCursor(scroll = false) {
    const mark = document.getElementById("cursor"), rect = cursorRect();
    mark.hidden = !rect;
    if (!rect) return;
    Object.assign(mark.style, {left: `${rect.left + scrollX}px`, top: `${rect.top + scrollY}px`, width: `${Math.max(rect.width, 8)}px`, height: `${rect.height}px`});
    // Native mouse selection owns scrolling. In SVG, WebKit's Range rectangle
    // can point at a different label, so selectionchange must not scroll to it.
    if (scroll) mark.scrollIntoView({block: "nearest"});
  }

  function placeCaret(element) {
    const text = element && document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
    if (text) window.getSelection().collapse(text, 0);
  }

  function linkAtCaret() {
    const [node] = caret();
    let element = node && (node.nodeType === 3 ? node.parentElement : node);
    return element && element.closest ? element.closest("a[href]") : null;
  }

  function cellAtCursor() {
    const [node] = mode === "V" ? cursor : caret();
    const element = node && (node.nodeType === 3 ? node.parentElement : node);
    return element && element.closest ? element.closest("th, td") : null;
  }

  function moveToCell(cell) {
    if (!cell) return;
    const target = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT).nextNode() || cell;
    move((selection, alter) => alter === "extend" ? selection.extend(target, 0) : selection.collapse(target, 0));
    cell.scrollIntoView({block: "nearest", inline: "nearest"});
  }

  function rowStep(step, exitTable = false) {
    const cell = cellAtCursor();
    if (!cell) return;
    const table = cell.closest("table"), row = table.rows[cell.parentElement.rowIndex + step];
    if (row && row.cells.length) moveToCell(row.cells[Math.min(cell.cellIndex, row.cells.length - 1)]);
    else if (exitTable) {
      move((selection, alter) => {
        const origin = caret();
        while (table.contains(selection.focusNode)) {
          const previous = caret();
          selection.modify(alter, step > 0 ? "forward" : "backward", "line");
          if (selection.focusNode === previous[0] && selection.focusOffset === previous[1]) {
            if (alter === "extend") selection.extend(...origin);
            else selection.collapse(...origin);
            break;
          }
        }
      });
    }
  }

  function nextCell() {
    const cell = cellAtCursor();
    if (!cell) return;
    const row = cell.parentElement, rows = row.closest("table").rows;
    const nextRow = rows[row.rowIndex + 1];
    moveToCell(row.cells[cell.cellIndex + 1] || (nextRow && nextRow.cells[0]));
  }

  function cellLineStep(cell, direction) {
    move((selection, alter) => {
      const origin = caret();
      selection.modify(alter, direction, "line");
      if (!cell.contains(selection.focusNode)) {
        if (alter === "extend") selection.extend(...origin);
        else selection.collapse(...origin);
      }
    });
  }

  function sourceLineBounds(lineNumber) {
    if (!Number.isInteger(lineNumber) || lineNumber < 1) return null;
    let start = 0;
    for (let line = 1; line < lineNumber; line++) {
      const newline = currentSource.indexOf("\n", start);
      if (newline < 0) return null;
      start = newline + 1;
    }
    let end = currentSource.indexOf("\n", start);
    if (end < 0) end = currentSource.length;
    if (end > start && currentSource[end - 1] === "\r") end--;
    return {start, end, text: currentSource.slice(start, end)};
  }

  function sourceLinesBounds(firstLine, lastLine) {
    if (!Number.isInteger(firstLine) || !Number.isInteger(lastLine) || firstLine < 1 || lastLine < firstLine) return null;
    const first = sourceLineBounds(firstLine), last = sourceLineBounds(lastLine);
    if (!first || !last) return null;
    return {start: first.start, end: last.end, text: currentSource.slice(first.start, last.end)};
  }

  function splitTableCells(line) {
    const pipes = [];
    let ticks = 0;
    for (let index = 0; index < line.length; index++) {
      if (line[index] === "`") {
        let end = index + 1;
        while (line[end] === "`") end++;
        const count = end - index;
        ticks = ticks === count ? 0 : (ticks === 0 ? count : ticks);
        index = end - 1;
      } else if (line[index] === "|" && ticks === 0) {
        let slashes = 0;
        for (let before = index - 1; before >= 0 && line[before] === "\\"; before--) slashes++;
        if (slashes % 2 === 0) pipes.push(index);
      }
    }
    const leading = line.slice(0, pipes[0] ?? line.length).trim() === "" && pipes[0] === line.search(/\S/) ? 1 : 0;
    const trailing = pipes.length && line.slice(pipes[pipes.length - 1] + 1).trim() === "" && line.trimEnd().endsWith("|") ? 1 : 0;
    const separators = pipes.slice(leading, pipes.length - trailing);
    const cells = [];
    let start = leading ? pipes[0] + 1 : 0;
    for (const separator of separators) {
      cells.push({start, end: separator});
      start = separator + 1;
    }
    cells.push({start, end: trailing ? pipes[pipes.length - 1] : line.length});
    return cells.map(cell => {
      let left = cell.start, right = cell.end;
      while (left < right && /\s/.test(line[left])) left++;
      while (right > left && /\s/.test(line[right - 1])) right--;
      return {start: left, end: right, text: line.slice(left, right)};
    });
  }

  function editableRange() {
    const cell = cellAtCursor();
    if (cell) {
      if (cell.childElementCount) return null;
      const row = cell.closest("tr"), bounds = sourceLineBounds(Number(row && row.dataset.sourceStart));
      if (!bounds) return null;
      const part = splitTableCells(bounds.text)[cell.cellIndex];
      if (!part || cell.textContent !== part.text) return null;
      return {start: bounds.start + part.start, end: bounds.start + part.end, text: part.text, node: cell, kind: "cell"};
    }

    const [node] = mode === "V" ? cursor : caret();
    let element = node && (node.nodeType === 3 ? node.parentElement : node);
    const block = element && element.closest ? element.closest("p, h1, h2, h3, h4, h5, h6") : null;
    if (!block) return null;
    const bounds = sourceLinesBounds(Number(block.dataset.sourceStart), Number(block.dataset.sourceEnd));
    if (!bounds) return null;

    const heading = /^(\s{0,3}#{1,6}\s+)(.*?)(\s+#+\s*)?$/.exec(bounds.text);
    if (/^H[1-6]$/.test(block.tagName) && heading) {
      const start = heading[1].length;
      return {start: bounds.start + start, end: bounds.start + start + heading[2].length, text: heading[2], node: block, kind: "heading"};
    }

    if (block.tagName === "P") {
      const listItem = block.closest("li");
      if (listItem) {
        const marker = /^(\s*(?:[-+*]|\d+[.)])\s+)(.*)$/.exec(bounds.text);
        if (!marker || listItem.querySelector("p") !== block) return null;
        return {start: bounds.start + marker[1].length, end: bounds.end, text: marker[2], node: block, kind: "list"};
      }
      if (block.closest("blockquote")) return null;
      return {start: bounds.start, end: bounds.end, text: bounds.text, node: block, kind: "paragraph"};
    }
    return null;
  }

  function lineCount(text) {
    return text.split(/\r\n|\r|\n/).length;
  }

  function shiftSourceLines(afterLine, delta) {
    if (!delta) return;
    document.querySelectorAll("[data-source-start]").forEach(node => {
      const start = Number(node.dataset.sourceStart), end = Number(node.dataset.sourceEnd);
      if (start > afterLine) node.dataset.sourceStart = String(start + delta);
      if (end >= afterLine) node.dataset.sourceEnd = String(end + delta);
    });
  }

  function renderBlock(sourceText, firstLine) {
    const tokens = md.parse(sourceText, {});
    tokens.forEach(token => { if (token.map) token.map = token.map.map(line => line + firstLine - 1); });
    const template = document.createElement("template");
    template.innerHTML = md.renderer.render(tokens, md.options, {});
    return {nodes: Array.from(template.content.children), sources: imageSources(tokens)};
  }

  function closeEditor(cancelled) {
    if (!editState) return;
    const {origin, node} = editState;
    document.getElementById("quickmarkview-editor")?.remove();
    editState = null;
    post({type: "editFinished", cancelled: Boolean(cancelled), revision: window.quickMarkview.currentRevision});
    mode = "";
    if (cancelled) {
      if (origin[0] && origin[0].isConnected) window.getSelection().collapse(...origin);
      else placeCaret(node);
    }
    drawCursor();
  }

  function beginEdit() {
    if (editState) return;
    const range = editableRange();
    if (!range) { post({type: "editUnavailable", revision: window.quickMarkview.currentRevision}); return; }
    const origin = mode === "V" ? cursor : caret();
    mode = ""; pending = "";
    const rect = range.node.getBoundingClientRect();
    const editor = document.createElement("div");
    editor.id = "quickmarkview-editor";
    editor.className = "quickmarkview-editor";
    editor.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 420))}px`;
    editor.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - 100))}px`;
    editor.innerHTML = '<textarea aria-label="Edit Markdown text" rows="1"></textarea><div class="quickmarkview-editor-hint"></div>';
    document.body.appendChild(editor);
    const input = editor.querySelector("textarea");
    input.value = range.text;
    editState = {...range, origin, editor, input, revision: window.quickMarkview.currentRevision};
    post({type: "editStarted", revision: editState.revision});
    const multiline = range.kind === "paragraph";
    editor.querySelector(".quickmarkview-editor-hint").textContent = multiline ? "Enter save · Shift+Enter newline · Esc cancel" : "Enter save · Esc cancel";
    input.focus(); input.select();
    const resizeInput = () => {
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    };
    input.addEventListener("input", resizeInput);
    resizeInput();
    input.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); closeEditor(true); }
      else if (event.key === "Enter" && event.shiftKey) { if (!multiline) event.preventDefault(); }
      else if (event.key === "Enter") {
        event.preventDefault();
        if (!multiline && input.value.includes("\n")) return;
        const lineEnding = editState.text.includes("\r\n") ? "\r\n" : "\n";
        const sourceText = input.value.replace(/\n/g, lineEnding);
        editState.sourceText = sourceText;
        input.disabled = true;
        editor.querySelector(".quickmarkview-editor-hint").textContent = "Saving…";
        post({type: "editText", revision: editState.revision, start: editState.start, end: editState.end,
          oldText: editState.text, newText: sourceText});
      }
    });
  }

  function finishEdit(success, revision, error) {
    if (!editState) return;
    if (!success) {
      editState.input.disabled = false;
      editState.editor.querySelector(".quickmarkview-editor-hint").textContent = error || "Could not save · Esc cancel";
      return;
    }
    const edit = editState;
    currentSource = currentSource.slice(0, edit.start) + edit.sourceText + currentSource.slice(edit.end);
    let caretNode = edit.node, images = [];
    if (edit.kind === "paragraph") {
      const firstLine = Number(edit.node.dataset.sourceStart);
      shiftSourceLines(Number(edit.node.dataset.sourceEnd), lineCount(edit.sourceText) - lineCount(edit.text));
      const rendered = renderBlock(edit.sourceText, firstLine);
      edit.node.replaceWith(...rendered.nodes);
      caretNode = rendered.nodes[0];
      images = rendered.sources;
    } else {
      edit.node.innerHTML = md.renderInline(edit.sourceText);
      images = imageSources(md.parseInline(edit.sourceText, {}));
    }
    if (edit.kind === "heading" && edit.node.id) {
      const tocLink = document.querySelector(`#toc a[href="#${CSS.escape(edit.node.id)}"]`);
      if (tocLink) tocLink.textContent = edit.node.textContent;
    }
    window.quickMarkview.currentRevision = Number(revision);
    if (images.length) post({type: "resolveImages", sources: images, revision: window.quickMarkview.currentRevision});
    closeEditor(false);
    placeCaret(caretNode);
    post({type: "selectionCleared", revision: window.quickMarkview.currentRevision});
  }

  function followLink(anchor) {
    const href = anchor.getAttribute("href") || "";
    if (/^(https?:|mailto:)/i.test(href) || href.startsWith("//")) return false;
    if (href.startsWith("#")) return false;
    const block = anchor.closest("[data-source-start]");
    post({type: "openLink", href, fromLine: Number(block && block.dataset.sourceStart) || 1});
    return true;
  }

  // Mirrors WKWebView.find: case-insensitive, document order, skipping hidden and non-rendered text.
  function findStatus(query) {
    const needle = String(query).toLowerCase().replace(/\s/g, " ");
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: node => node.parentElement.closest("style, script, [hidden]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const selection = window.getSelection(), range = selection.rangeCount ? selection.getRangeAt(0) : null;
    let text = "", caret = -1;
    for (let node; (node = walker.nextNode());) {
      if (range && node === range.startContainer) caret = text.length + range.startOffset;
      text += node.data;
    }
    text = text.toLowerCase().replace(/\s/g, " ");
    let index = 0, total = 0;
    for (let at = needle ? text.indexOf(needle) : -1; at >= 0; at = text.indexOf(needle, at + needle.length)) {
      total++;
      if (at === caret) index = total;
    }
    return {index, total};
  }

  function visibleLine() {
    const visible = Array.from(document.querySelectorAll("[data-source-start]"))
      .filter(node => node.getBoundingClientRect().bottom >= 0)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    return Number(visible && visible.dataset.sourceStart) || 1;
  }

  // Expands the collapsed selection to the rendered line it sits on.
  function currentLine() {
    const selection = window.getSelection();
    selection.modify("move", "backward", "lineboundary");
    const start = caret();
    selection.modify("move", "forward", "lineboundary");
    return [start, caret()];
  }

  function isBefore(a, b) {
    const range = document.createRange();
    range.setStart(...b);
    return range.comparePoint(...a) < 0;
  }

  function selectLines() {
    cursor = caret();
    const [start, end] = currentLine(), down = !isBefore(start, lineAnchor[0]);
    window.getSelection().setBaseAndExtent(...(down ? lineAnchor[0] : lineAnchor[1]), ...(down ? end : start));
  }

  function enterLineVisual() {
    const selection = window.getSelection(), focus = caret();
    if (!focus[0]) return;
    selection.collapse(selection.anchorNode, selection.anchorOffset);
    lineAnchor = currentLine();
    selection.collapse(...focus);
    mode = "V";
    selectLines();
  }

  function move(step) {
    const selection = window.getSelection();
    if (mode === "V") selection.collapse(...cursor);
    step(selection, mode === "v" ? "extend" : "move");
    if (mode === "V") selectLines();
    drawCursor(true);
  }

  const motion = (direction, granularity) => move((selection, alter) => selection.modify(alter, direction, granularity));

  // Scrolls half a page and moves the cursor by lines until it has covered the same distance.
  function halfPage(sign) {
    const distance = sign * window.innerHeight / 2, rect = cursorRect(), target = rect && rect.top + window.scrollY + distance;
    window.scrollBy(0, distance);
    if (!rect) return;
    const reached = point => { const next = rectAt(point); return next && sign * (next.top + window.scrollY - target) >= 0; };
    move((selection, alter) => {
      for (let point = caret(); !reached(point);) {
        selection.modify(alter, sign > 0 ? "forward" : "backward", "line");
        const next = caret();
        if (next[0] === point[0] && next[1] === point[1]) return;
        point = next;
      }
    });
  }

  function leaveVisual() {
    const [node, offset] = mode === "V" ? cursor : caret();
    mode = "";
    if (node) window.getSelection().collapse(node, offset);
  }

  // Review decorations live outside #content. In particular, deleted source
  // never acquires current-source coordinates or enters a sent selection.
  let reviewChanges = [], reviewTargets = [], reviewIndex = -1, reviewCaret = null, reviewSignature = "";
  const reviewLayer = document.createElement("div");
  reviewLayer.id = "review-marks";
  document.body.appendChild(reviewLayer);
  const reviewDetails = document.createElement("section");
  reviewDetails.id = "review-details";
  reviewDetails.hidden = true;
  reviewDetails.setAttribute("aria-label", "Previous source");
  const reviewTitle = document.createElement("strong"), reviewClose = document.createElement("button"), reviewText = document.createElement("textarea");
  reviewClose.textContent = "Close (Esc)";
  reviewClose.type = "button";
  reviewText.readOnly = true;
  reviewText.setAttribute("aria-label", "Previous source (read only)");
  reviewDetails.append(reviewTitle, reviewClose, reviewText);
  document.body.appendChild(reviewDetails);
  function closeReviewDetails() {
    reviewDetails.hidden = true;
    document.getElementById("content").focus({preventScroll: true});
  }
  reviewClose.onclick = closeReviewDetails;
  reviewDetails.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); closeReviewDetails(); }
  });

  function reviewKind(change) {
    return change.oldStart === change.oldEnd ? "added" : change.newStart === change.newEnd ? "deleted" : "modified";
  }

  function layoutReviewMarks() {
    const content = document.getElementById("content");
    content.querySelectorAll(".review-added, .review-modified").forEach(node => node.classList.remove("review-added", "review-modified"));
    reviewLayer.replaceChildren();
    const nodes = Array.from(content.querySelectorAll("[data-source-start]")).filter(node => node.getClientRects().length);
    const rect = content.getBoundingClientRect();
    const markerTops = [];
    reviewTargets = reviewChanges.map((change, index) => {
      const kind = reviewKind(change), first = change.newStart + 1, last = change.newEnd;
      const overlaps = nodes.filter(node => Number(node.dataset.sourceStart) <= last && Number(node.dataset.sourceEnd) >= first);
      // Only the smallest mapped blocks get backgrounds: a changed list item
      // must not color its entire enclosing list or blockquote.
      const leaves = overlaps.filter(node => !overlaps.some(other => other !== node && node.contains(other)));
      if (kind !== "deleted") leaves.forEach(node => node.classList.add(`review-${kind}`));
      const following = nodes.filter(node => Number(node.dataset.sourceStart) >= first)
        .sort((a, b) => Number(a.dataset.sourceStart) - Number(b.dataset.sourceStart) || Number(a.dataset.sourceEnd) - Number(b.dataset.sourceEnd))[0];
      const previous = nodes.filter(node => Number(node.dataset.sourceEnd) < first)
        .sort((a, b) => Number(b.dataset.sourceEnd) - Number(a.dataset.sourceEnd) || Number(b.dataset.sourceStart) - Number(a.dataset.sourceStart))[0];
      const enclosing = nodes.filter(node => Number(node.dataset.sourceStart) < first && Number(node.dataset.sourceEnd) >= first)
        .sort((a, b) => (Number(a.dataset.sourceEnd) - Number(a.dataset.sourceStart)) - (Number(b.dataset.sourceEnd) - Number(b.dataset.sourceStart)))[0];
      const node = kind !== "deleted" && leaves[0] || enclosing || following || previous || null;
      const nodeRect = node && node.getBoundingClientRect();
      const atEnd = !enclosing && !following && previous;
      const top = (nodeRect ? atEnd ? nodeRect.bottom : nodeRect.top : rect.top + 38) + window.scrollY;
      let markerTop = top;
      while (markerTops.some(other => Math.abs(other - markerTop) < 23)) markerTop += 23;
      markerTops.push(markerTop);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `review-marker review-${kind}`;
      if (index === reviewIndex) button.classList.add("review-current");
      const label = kind === "deleted" ? `−${change.oldEnd - change.oldStart}` : kind === "added" ? `+${change.newEnd - change.newStart}` : "~";
      button.dataset.label = label;
      button.setAttribute("aria-label", `${kind} change ${index + 1}${change.oldEnd > change.oldStart ? "; show previous source" : ""}`);
      button.title = kind === "added" ? `Added lines ${first}–${last}`
        : kind === "deleted" ? `${change.oldEnd - change.oldStart} lines deleted · click to view previous source`
        : `Modified lines ${first}–${last} · click to view previous source`;
      Object.assign(button.style, {left: `${Math.max(2, rect.left + window.scrollX + 8)}px`, top: `${markerTop}px`});
      button.addEventListener("mousedown", event => event.preventDefault());
      button.onclick = () => {
        jumpToReviewChange(index);
        if (change.oldEnd > change.oldStart) {
          reviewTitle.textContent = `Previous source · lines ${change.oldStart + 1}–${change.oldEnd}`;
          reviewText.value = change.oldText;
          reviewDetails.hidden = false;
          reviewText.focus({preventScroll: true});
        }
      };
      reviewLayer.appendChild(button);
      return {node, top, button};
    });
  }

  function jumpToReviewChange(index) {
    const target = reviewTargets[index];
    if (!target) return false;
    reviewDetails.hidden = true;
    mode = "";
    if (target.node) placeCaret(target.node);
    else window.getSelection().collapse(document.getElementById("content"), 0);
    reviewIndex = index;
    reviewCaret = caret();
    window.scrollTo(0, Math.max(0, target.top - 70));
    reviewLayer.querySelectorAll(".review-current").forEach(node => node.classList.remove("review-current"));
    target.button.classList.add("review-current");
    drawCursor();
    return true;
  }

  function stepReviewChange(direction) {
    const point = caret();
    const atReview = reviewCaret && point[0] === reviewCaret[0] && point[1] === reviewCaret[1];
    let next;
    if (atReview) next = reviewIndex + direction;
    else {
      const line = lineRange([point[0]])?.lineStart || visibleLine();
      next = direction > 0 ? reviewChanges.findIndex(change => change.newEnd >= line || change.newStart + 1 >= line)
        : reviewChanges.findLastIndex(change => change.newStart + 1 <= line);
    }
    if (next < 0 || next >= reviewChanges.length) {
      post({type: "navigateReviewFile", direction, revision: window.quickMarkview.currentRevision});
    } else jumpToReviewChange(next);
  }

  new ResizeObserver(() => layoutReviewMarks()).observe(document.getElementById("content"));
  window.addEventListener("resize", layoutReviewMarks);

  let zoomRefreshFrame = null;
  const zoomActions = {"+": "in", "=": "reset", "-": "out"};
  const bindings = {
    "+": () => post({type: "zoom", action: "in", revision: window.quickMarkview.currentRevision}),
    "=": () => post({type: "zoom", action: "reset", revision: window.quickMarkview.currentRevision}),
    "-": () => post({type: "zoom", action: "out", revision: window.quickMarkview.currentRevision}),
    "[[": () => stepReviewChange(-1),
    "]]": () => stepReviewChange(1),
    " cc": () => post({type: "acknowledgeChanges", revision: window.quickMarkview.currentRevision}),
    h: () => motion("backward", "character"),
    j: () => cellAtCursor() ? rowStep(1, true) : motion("forward", "line"),
    k: () => cellAtCursor() ? rowStep(-1, true) : motion("backward", "line"),
    l: () => motion("forward", "character"),
    J: () => { const cell = cellAtCursor(); if (cell) cellLineStep(cell, "forward"); },
    K: () => { const cell = cellAtCursor(); if (cell) cellLineStep(cell, "backward"); },
    [TAB]: nextCell,
    "0": () => motion("backward", "lineboundary"),
    $: () => motion("forward", "lineboundary"),
    gg: () => motion("backward", "documentboundary"),
    G: () => motion("forward", "documentboundary"),
    [controls.f]: () => halfPage(1),
    [controls.b]: () => halfPage(-1),
    [controlFollow]: () => { const anchor = linkAtCaret(); if (anchor && !followLink(anchor)) anchor.click(); },
    [controlBack]: () => post({type: "back", fromLine: visibleLine()}),
    e: beginEdit,
    v: () => { if (mode === "v") leaveVisual(); else mode = "v"; },
    V: () => { if (mode === "V") leaveVisual(); else enterLineVisual(); },
    [ESC]: leaveVisual,
    " aa": () => {
      if (!mode && window.getSelection().isCollapsed) { enterLineVisual(); sendSelection(); }
      post({type: "requestInput"});
    },
    " ay": () => {
      if (!mode && window.getSelection().isCollapsed) enterLineVisual();
      sendSelection();
      post({type: "stash"});
      leaveVisual();
    },
    " ax": () => {
      const selection = window.getSelection();
      const range = lineRange(selection.isCollapsed ? [caret()[0]] : [selection.anchorNode, selection.focusNode]);
      if (range) post({type: "unstash", ...range});
    },
    [" a" + ESC]: () => post({type: "clearStash"})
  };
  const isPrefix = keys => Object.keys(bindings).some(sequence => sequence.startsWith(keys));

  document.addEventListener("keydown", event => {
    if (mediaViewer.open) {
      if (event.key === "Escape") { event.preventDefault(); closeMedia(); }
      else if (!event.metaKey && !event.altKey && !event.ctrlKey && ["+", "-", "="].includes(event.key)) {
        event.preventDefault();
        mediaAction(event.key === "+" ? "in" : event.key === "-" ? "out" : "fit");
      }
      return;
    }
    const media = event.target instanceof Element && event.target.closest('#content img, #content .mermaid[role="button"]');
    if (media && !event.metaKey && !event.altKey && !event.ctrlKey && ["Enter", " "].includes(event.key) && openMedia(media)) {
      event.preventDefault();
      return;
    }
    if (event.metaKey || event.altKey || event.isComposing) return;
    if (Object.hasOwn(zoomActions, event.key)) {
      const input = element => element instanceof Element &&
        (element.closest("input, textarea") || element.isContentEditable);
      if (event.ctrlKey || editState || input(event.target) || input(document.activeElement) ||
          !window.quickMarkview.currentRevision) return;
      event.preventDefault();
      pending = "";
      bindings[event.key]();
      return;
    }
    if (event.ctrlKey && !event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      pending = "";
      post({type: "navigateFile", direction: event.key === "ArrowRight" ? "next" : "previous", fromLine: visibleLine()});
      return;
    }
    if (!event.ctrlKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const cell = cellAtCursor();
      if (cell) {
        event.preventDefault();
        pending = "";
        const down = event.key === "ArrowDown";
        if (event.shiftKey) cellLineStep(cell, down ? "forward" : "backward");
        else rowStep(down ? 1 : -1);
        return;
      }
    }
    const key = event.key === "Tab" && !event.shiftKey ? TAB : event.key === "Escape" ? ESC : event.ctrlKey ? controls[event.key] : event.key;
    if (!key || key.length !== 1) return;
    const keys = isPrefix(pending + key) ? pending + key : key;
    pending = "";
    if (!isPrefix(keys)) return;
    event.preventDefault();
    if (bindings[keys]) bindings[keys](); else pending = keys;
  });
  document.addEventListener("click", event => {
    const media = event.target instanceof Element ? event.target.closest("#content img, #content .mermaid") : null;
    if (media && window.getSelection().isCollapsed && openMedia(media)) {
      event.preventDefault();
      return;
    }
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (anchor && followLink(anchor)) event.preventDefault();
  });
  document.addEventListener("mousedown", () => { mode = ""; });
  window.addEventListener("focus", restoreSelection);

  window.quickMarkview = {
    refreshAfterZoom: function () {
      if (zoomRefreshFrame !== null) cancelAnimationFrame(zoomRefreshFrame);
      zoomRefreshFrame = requestAnimationFrame(() => {
        zoomRefreshFrame = null;
        layoutReviewMarks();
        drawCursor(false);
      });
    },
    currentLine: null,
    currentRevision: 0,
    renderVersion: 0,
    imagesReady: Promise.resolve(),
    resolveImagesReady: null,
    setImageSources: function (revision, sources) {
      if (Number(revision) !== this.currentRevision) return;
      const images = Array.from(document.querySelectorAll("img"));
      images.forEach(image => {
        const source = image.getAttribute("src");
        if (source && sources[source]) image.src = sources[source];
      });
      const pending = images.filter(image => image.src.startsWith("data:") && !image.complete)
        .map(image => new Promise(resolve => { image.onload = image.onerror = resolve; }));
      Promise.all(pending).then(() => {
        if (this.resolveImagesReady) { this.resolveImagesReady(); this.resolveImagesReady = null; }
      });
    },
    setDocument: function (source, line, revision, language) {
      closeMedia();
      if (editState) closeEditor(true);
      const oldScroll = window.scrollY;
      const version = ++this.renderVersion;
      reviewChanges = []; reviewIndex = -1; reviewCaret = null; reviewSignature = "";
      pending = "";
      reviewDetails.hidden = true;
      reviewLayer.replaceChildren();
      const env = {};
      const text = String(source || "");
      currentSource = text;
      const tokens = language === null || language === undefined ? md.parse(text, env) : null;
      const content = document.getElementById("content");
      const toc = document.getElementById("toc");
      if (language !== null && language !== undefined) {
        const html = highlightedCode(text, language);
        content.innerHTML = `<pre><code class="hljs language-${esc(hljs.getLanguage(language) ? language : "plaintext")}">${wrapHighlightedLines(html, 1)}</code></pre>`;
        toc.innerHTML = "";
      } else {
        content.innerHTML = md.renderer.render(tokens, md.options, env);
        content.querySelectorAll("img").forEach(image => makeMediaFocusable(image, image.alt || "image"));
      }
      applyStashMarks();
      this.currentRevision = Number(revision || 0);
      if (tokens) {
        const sources = imageSources(tokens);
        if (sources.length) {
          this.imagesReady = new Promise(resolve => { this.resolveImagesReady = resolve; });
          post({type: "resolveImages", sources, revision: this.currentRevision});
        } else this.imagesReady = Promise.resolve();
      }
      toc.innerHTML = tokens ? tokens.filter(t => t.type === "heading_open").map((open, n) => {
        const inlineToken = tokens[tokens.indexOf(open) + 1], label = inlineToken ? inlineToken.content : "";
        const id = `heading-${open.map ? open.map[0] + 1 : n + 1}`;
        open.attrSet("id", id);
        // The content is already escaped by markdown-it, and this is only a
        // compact navigation label, not a second HTML rendering pass.
        return `<a class="toc-${open.tag.slice(1)}" href="#${id}">${esc(label)}</a>`;
      }).join("") : "";
      // Set heading IDs after rendering because the table of contents above
      // intentionally does not mutate the already rendered token stream.
      if (tokens) tokens.forEach((token, index) => { if (token.type === "heading_open") { const id = `heading-${token.map ? token.map[0] + 1 : index + 1}`; const heading = document.querySelector(`h${token.tag.slice(1)}[data-source-start="${token.map[0] + 1}"]`); if (heading) heading.id = id; } });
      const diagrams = Array.from(document.querySelectorAll(".mermaid"));
      const renders = diagrams.map(container => renderMermaid(container, version));
      this.currentLine = line || null;
      Promise.all([...renders, this.imagesReady]).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
        if (version !== this.renderVersion) return;
        let caret;
        if (this.currentLine) caret = this.scrollToLine(this.currentLine);
        else { window.scrollTo(0, oldScroll); caret = Array.from(document.querySelectorAll("[data-source-start]")).find(node => node.getBoundingClientRect().top >= 0); }
        mode = ""; placeCaret(caret);
        layoutReviewMarks();
        post({type: "ready", revision: this.currentRevision});
      })));
    },
    scrollToLine: function (line) {
      const wanted = Number(line);
      const mapped = Array.from(document.querySelectorAll("[data-source-start]")).filter(node => Number(node.dataset.sourceStart) <= wanted && Number(node.dataset.sourceEnd) >= wanted);
      const fallback = Array.from(document.querySelectorAll("[data-source-start]")).filter(node => Number(node.dataset.sourceStart) <= wanted).pop();
      const element = mapped[0] || fallback || document.querySelector("[data-source-start]");
      if (element) element.scrollIntoView({block: "start"});
      return element;
    },
    toggleSidebar: function () {
      const toc = document.getElementById("toc");
      toc.hidden = !toc.hidden;
      drawCursor();
    },
    setStashMarks: function (ranges) { stashRanges = ranges; applyStashMarks(); },
    setReviewChanges: function (changes, revision) {
      if (Number(revision) !== this.currentRevision) return;
      const signature = String(revision) + JSON.stringify(changes);
      if (signature === reviewSignature) return;
      reviewSignature = signature;
      reviewChanges = changes;
      reviewIndex = -1; reviewCaret = null;
      reviewDetails.hidden = true;
      layoutReviewMarks();
    },
    jumpToReviewChange: jumpToReviewChange,
    visibleLine: visibleLine,
    findStatus: findStatus,
    selectedText: sendSelection,
    finishEdit: finishEdit,
    cancelEdit: function () { if (editState) closeEditor(true); }
  };
  document.addEventListener("selectionchange", () => { rememberSelection(); sendSelection(); drawCursor(); });
})();
