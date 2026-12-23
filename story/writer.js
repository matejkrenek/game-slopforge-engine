// A place to write in Markdown that looks formatted while writing. The text stays plain Markdown, its marks show only where the cursor is
import {
  Annotation, Decoration, EditorState, EditorView, Language, Prec, Strikethrough, Table, TaskList, Transaction, ViewPlugin, WidgetType,
  defaultKeymap, defineLanguageFacet, ensureSyntaxTree, history, historyKeymap, keymap, languageDataProp, parser, placeholder, search, searchKeymap, syntaxTree
} from './codemirror.js';

// Left out: headings by underlining, code by indenting and HTML, they would change the look of ordinary writing by surprise
const data = defineLanguageFacet();
const language = new Language(data, parser.configure([Strikethrough, Table, TaskList,
  { remove: ['SetextHeading', 'IndentedCode', 'HTMLBlock', 'HTMLTag'], props: [languageDataProp.add({ Document: data })] }]), [], 'markdown');

const TAB = '    ', STEP = 1.5;   // STEP: em per level of a list
const PREFIX = /^(\s*)(?:([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?|((?:>\s?)+))/;   // of a list or a quote

class Mark extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(o) { return o.text === this.text; }
  toDOM() { const s = document.createElement('span'); s.className = 'md-bullet'; s.textContent = this.text; return s; }
}
class Check extends WidgetType {
  constructor(done) { super(); this.done = done; }
  eq(o) { return o.done === this.done; }
  toDOM(view) {
    const s = document.createElement('span'), box = document.createElement('input');
    s.className = 'md-bullet';
    box.type = 'checkbox';
    box.checked = this.done;
    box.setAttribute('aria-label', 'Done');
    box.addEventListener('mousedown', e => e.preventDefault());   // the cursor stays where it was
    box.addEventListener('click', e => {
      e.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(s)), at = line.from + line.text.search(/\[[ xX]\]/) + 1;
      view.dispatch({ changes: { from: at, to: at + 1, insert: this.done ? ' ' : 'x' } });
    });
    s.append(box);
    return s;
  }
  ignoreEvent() { return true; }
}
class Rule extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement('span'); s.className = 'md-rule'; return s; }
}

const hidden = Decoration.replace({}), styles = {}, lines = {};
const style = c => styles[c] ??= Decoration.mark({ class: c }), whole = c => lines[c] ??= Decoration.line({ class: c });
const INLINE = { StrongEmphasis: 'md-strong', Emphasis: 'md-em', Strikethrough: 'md-strike', InlineCode: 'md-code', Link: 'md-link' };

function decorate(view) {
  const { state } = view, { doc } = state, all = [], solid = [];
  const touched = (from, to) => view.hasFocus && state.selection.ranges.some(r => r.from <= to && r.to >= from);
  const lineTouched = pos => { const l = doc.lineAt(pos); return touched(l.from, l.to); };
  const prefix = (from, to, deco) => { const d = deco.range(from, to); all.push(d); solid.push(d); };
  for (const { from, to } of view.visibleRanges) syntaxTree(state).iterate({ from, to, enter(n) {
    const { name } = n;
    if (name in INLINE) return void all.push(style(INLINE[name]).range(n.from, n.to));
    if (name.startsWith('ATXHeading')) return void all.push(whole('md-h' + Math.min(4, +name.at(-1))).range(doc.lineAt(n.from).from));
    if (name === 'HeaderMark') {
      if (lineTouched(n.from)) return void all.push(style('md-mark').range(n.from, n.to));
      const first = n.from === n.node.parent.from, end = first && doc.sliceString(n.to, n.to + 1) === ' ' ? n.to + 1 : n.to;
      all.push(hidden.range(n.from, end));
    } else if (['EmphasisMark', 'StrikethroughMark', 'CodeMark', 'LinkMark', 'URL', 'LinkTitle'].includes(name)) {
      const p = n.node.parent;
      if (!(p.name in INLINE)) return;
      all.push((touched(p.from, p.to) ? style('md-mark') : hidden).range(n.from, n.to));
    } else if (name === 'QuoteMark') {
      const l = doc.lineAt(n.from), end = doc.sliceString(n.to, n.to + 1) === ' ' ? n.to + 1 : n.to;
      all.push(whole('md-quote').range(l.from));
      prefix(n.from, end, hidden);
    } else if (name === 'ListMark') {
      const l = doc.lineAt(n.from), before = doc.sliceString(l.from, n.from), rest = /^\s+(?:\[([ xX])\]\s+)?/.exec(doc.sliceString(n.to, l.to));
      if (!rest) return;   // only the mark so far
      let level = 0;
      for (let p = n.node.parent; p; p = p.parent) if (/List$/.test(p.name)) level++;
      const mark = doc.sliceString(n.from, n.to), task = rest[1];
      all.push(Decoration.line({ class: task && task !== ' ' ? 'md-item md-done' : 'md-item', attributes: { style: `padding-left:${level * STEP}em` } }).range(l.from));
      prefix(before.trim() ? n.from : l.from, n.to + rest[0].length, Decoration.replace({ widget: task ? new Check(task !== ' ') : new Mark(/\d/.test(mark) ? mark : '•') }));
    } else if (name === 'HorizontalRule') {
      all.push(lineTouched(n.from) ? style('md-mark').range(n.from, n.to) : Decoration.replace({ widget: new Rule() }).range(n.from, n.to));
    } else if (name === 'FencedCode' || name === 'Table') {
      for (let p = Math.max(n.from, from); p <= Math.min(n.to, to);) { const l = doc.lineAt(p); all.push(whole('md-block').range(l.from)); p = l.to + 1; }
    }
  } });
  return { all: Decoration.set(all, true), solid: Decoration.set(solid, true) };
}
const looks = ViewPlugin.fromClass(class {
  constructor(view) { Object.assign(this, decorate(view)); this.tree = syntaxTree(view.state); }
  update(u) {
    const tree = syntaxTree(u.state);
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || tree !== this.tree) { Object.assign(this, decorate(u.view)); this.tree = tree; }
  }
}, { decorations: p => p.all, provide: p => EditorView.atomicRanges.of(view => view.plugin(p)?.solid ?? Decoration.none) });

// --- Commands
// Enter goes on with a list or a quote, on an empty item it ends it
function enter(view) {
  const { state } = view, { from, empty } = state.selection.main, line = state.doc.lineAt(from), m = PREFIX.exec(line.text);
  if (!empty || state.selection.ranges.length > 1 || !m || from < line.from + m[0].length || inCode(state, from)) return false;
  if (!line.text.slice(m[0].length).trim()) { view.dispatch({ changes: { from: line.from, to: line.to }, userEvent: 'delete' }); return true; }
  const [, space, mark, task, quote] = m, next = quote ?? (/\d/.test(mark) ? parseInt(mark) + 1 + mark.at(-1) : mark) + ' ' + (task ? '[ ] ' : ''), insert = '\n' + space + next;
  view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: 'input' });
  return true;
}
const above = (state, pos, ok) => { for (let n = (ensureSyntaxTree(state, pos, 100) ?? syntaxTree(state)).resolveInner(pos, -1); n; n = n.parent) if (ok(n)) return n; };
const inCode = (state, pos) => !!above(state, pos, n => n.name === 'FencedCode');
const chosen = state => { const { from, to } = state.selection.main, out = []; for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) out.push(state.doc.line(n)); return out; };
const level = by => view => {
  const items = chosen(view.state).filter(l => /^\s*([-*+]|\d+[.)])\s/.test(l.text));
  if (!items.length) return false;
  view.dispatch({ changes: items.map(l => by > 0 ? { from: l.from, insert: TAB } : { from: l.from, to: l.from + /^ {0,4}/.exec(l.text)[0].length }), userEvent: 'input' });
  return true;
};
// Bold and italic: the chosen text, or the word at the cursor. In text that already has it, it is taken off
const wrap = (name, mark) => view => {
  const { state } = view, { main } = state.selection, n = mark.length, word = main.empty ? state.wordAt(main.head) : null;
  const { from, to } = word ?? main;
  const node = above(state, from + (from < to ? 1 : 0), x => x.name === name && x.from <= from && x.to >= to)
    ?? above(state, to, x => x.name === name && x.from >= from && x.to <= to);
  if (node) view.dispatch({ changes: [{ from: node.from, to: node.from + n }, { from: node.to - n, to: node.to }], userEvent: 'input' });
  else if (from === to) {
    const inside = state.sliceDoc(from - n, from) === mark && state.sliceDoc(to, to + n) === mark;
    view.dispatch(inside ? { changes: { from: from - n, to: to + n }, userEvent: 'input' } : { changes: { from, insert: mark + mark }, selection: { anchor: from + n }, userEvent: 'input' });
  } else {
    const changes = [];
    for (const l of chosen(state)) {   // every line by itself, a mark does not reach over paragraphs
      const skip = Math.max(from, l.from + (/^\s*(?:#{1,6}\s+)?/.exec(l.text.slice(PREFIX.exec(l.text)?.[0].length ?? 0))[0].length + (PREFIX.exec(l.text)?.[0].length ?? 0))), end = Math.min(to, l.to);
      const text = state.sliceDoc(skip, Math.max(skip, end)), a = skip + text.length - text.trimStart().length, b = skip + text.trimEnd().length;
      if (a < b) changes.push({ from: a, insert: mark }, { from: b, insert: mark });
    }
    const set = state.changes(changes);
    view.dispatch({ changes: set, selection: { anchor: set.mapPos(from, 1), head: set.mapPos(to, -1) }, userEvent: 'input' });
  }
  return true;
};
// The start of the chosen lines: next(text, i) returns the new text of a line
const relined = next => view => {
  const rows = chosen(view.state), some = rows.length > 1 ? rows.filter(l => l.text.trim()) : rows;
  const set = view.state.changes(some.map((l, i) => {
    const text = next(l.text, i, some);
    let same = 0;   // what stays at the end of the line, so the cursor stays in its place
    while (same < Math.min(text.length, l.text.length) && text.at(-1 - same) === l.text.at(-1 - same)) same++;
    return { from: l.from, to: l.to - same, insert: text.slice(0, text.length - same) };
  }));
  view.dispatch({ changes: set, selection: view.state.selection.map(set, 1), userEvent: 'input' });
  return true;
};
const plain = text => text.replace(PREFIX, '$1').replace(/^\s*#{1,6}\s+/, '');
const starts = (re, mark) => relined((text, i, all) => all.every(l => re.test(l.text)) ? plain(text) : re.test(text) ? text : (/^\s*/.exec(text)[0]) + mark(i) + plain(text).trimStart());
const COMMANDS = {
  heading: relined((text, i, all) => { const now = /^(#{1,6})\s/.exec(all[0].text)?.[1].length ?? 0; return (now < 3 ? '#'.repeat(now + 1) + ' ' : '') + plain(text).trimStart(); }),   // large, medium, small, none
  bold: wrap('StrongEmphasis', '**'), italic: wrap('Emphasis', '*'),
  list: starts(/^\s*[-*+]\s+(?!\[[ xX]\]\s)/, () => '- '), numbers: starts(/^\s*\d+[.)]\s/, i => i + 1 + '. '), quote: starts(/^\s*>/, () => '> ')
};

const outside = Annotation.define();   // a change that nobody wrote here
// onChange(text) is called while writing
export function createWriter({ label, hint, onChange }) {
  const extensions = [
    language, looks, history(), search({ top: true }), placeholder(hint), EditorView.lineWrapping, EditorView.theme({}, { dark: true }),
    EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
    Prec.high(keymap.of([{ key: 'Enter', run: enter }, { key: 'Tab', run: level(1) }, { key: 'Shift-Tab', run: level(-1) }, { key: 'Mod-b', run: COMMANDS.bold }, { key: 'Mod-i', run: COMMANDS.italic }])),
    keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap]),
    EditorView.updateListener.of(u => { if (u.docChanged && !u.transactions.some(t => t.annotation(outside))) onChange(u.state.doc.toString()); })
  ];
  const fresh = text => EditorState.create({ doc: text, extensions }), view = new EditorView({ state: fresh('') });
  return {
    dom: view.dom,
    open(text) { view.setState(fresh(text)); view.scrollDOM.scrollTop = 0; },   // another file, with its own undo
    update(text) {   // the same file written elsewhere
      if (text === view.state.doc.toString()) return;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: Math.min(view.state.selection.main.head, view.state.toText(text).length) }, annotations: [outside.of(true), Transaction.addToHistory.of(false)] });
    },
    run(name) { COMMANDS[name](view); view.focus(); },
    focus() { view.focus(); }
  };
}
