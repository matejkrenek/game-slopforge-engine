// What story/writer.js uses of CodeMirror. After a change, or for a newer version, in an empty folder:
// npm i esbuild @codemirror/state @codemirror/view @codemirror/commands @codemirror/language @codemirror/search @lezer/markdown
// copy this file there and run
// npx esbuild codemirror.js --bundle --minify --format=esm --charset=utf8 --legal-comments=none "--banner:js=// CodeMirror 6 and Lezer, MIT License, (c) Marijn Haverbeke and others, https://codemirror.net. Built from tools/codemirror.js" --outfile=<engine>/story/codemirror.js
export { Annotation, EditorState, Prec, Transaction } from '@codemirror/state';
export { Decoration, EditorView, ViewPlugin, WidgetType, keymap, placeholder } from '@codemirror/view';
export { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
export { Language, defineLanguageFacet, ensureSyntaxTree, languageDataProp, syntaxTree } from '@codemirror/language';
export { search, searchKeymap } from '@codemirror/search';
export { Strikethrough, Table, TaskList, parser } from '@lezer/markdown';
