import CodeMirror from 'codemirror';
import 'codemirror/mode/xml/xml';
import 'codemirror/mode/css/css';
import 'codemirror/mode/javascript/javascript';
import 'codemirror/mode/htmlmixed/htmlmixed';
import 'codemirror/addon/edit/closetag';
import 'codemirror/addon/hint/show-hint';
import 'codemirror/addon/hint/html-hint';
import 'codemirror/addon/hint/css-hint';
import 'codemirror/addon/dialog/dialog';
import 'codemirror/addon/search/searchcursor';
import 'codemirror/addon/search/search';
import 'codemirror/addon/fold/foldcode';
import 'codemirror/addon/fold/foldgutter';
import 'codemirror/addon/fold/xml-fold';
import 'codemirror/addon/fold/brace-fold';
import 'codemirror/addon/dialog/dialog.css';
import 'codemirror/addon/hint/show-hint.css';
import 'codemirror/addon/fold/foldgutter.css';
import { format } from 'prettier/standalone';
import html from 'prettier/plugins/html';
import postcss from 'prettier/plugins/postcss';
import type { PageCode } from '../page-export';

export function mountCodeEditor(
  textarea: HTMLTextAreaElement,
  language: keyof PageCode,
) {
  return CodeMirror.fromTextArea(textarea, {
    mode: language === 'html' ? 'htmlmixed' : 'css',
    theme: 'zomak',
    indentUnit: 2,
    tabSize: 2,
    smartIndent: true,
    lineNumbers: true,
    autoCloseTags: language === 'html',
    foldGutter: true,
    gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
    hintOptions: { container: textarea.parentElement },
    dragDrop: false,
    lineWrapping: true,
    extraKeys: {
      Tab: 'indentSoftTab',
      'Ctrl-Space': 'autocomplete',
      'Alt-Space': 'autocomplete',
      'Ctrl-F': 'findPersistent',
      'Cmd-F': 'findPersistent',
    },
  });
}

function fragmentMarkup(source: string) {
  const template = document.createElement('template');
  template.innerHTML = source;
  return template.innerHTML;
}

export async function formatCode(language: keyof PageCode, source: string) {
  const output = await format(source, {
    parser: language,
    plugins: [html, postcss],
    tabWidth: 2,
    useTabs: false,
    htmlWhitespaceSensitivity: 'strict',
    embeddedLanguageFormatting: 'off',
  });
  if (language === 'css') return output;

  // Prettier adds a final newline. Preserve the original trailing text and
  // compare the parsed fragments so CSS white-space and inline text stay intact.
  const candidate = output.trimEnd() + (source.match(/\s*$/)?.[0] ?? '');
  if (fragmentMarkup(candidate) !== fragmentMarkup(source)) {
    throw new Error(
      'El formato cambiaría el contenido o los espacios del HTML.',
    );
  }
  return candidate;
}
