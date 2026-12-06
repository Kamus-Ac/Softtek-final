declare module 'codemirror' {
  interface CodeMirrorEditor {
    getValue(): string;
    setValue(value: string): void;
    getInputField(): HTMLElement;
    getCursor(): { line: number; ch: number };
    setCursor(position: { line: number; ch: number }): void;
    focus(): void;
    clearHistory(): void;
    on(event: 'change', callback: () => void): void;
    off(event: 'change', callback: () => void): void;
    refresh(): void;
    toTextArea(): void;
  }

  const CodeMirror: {
    fromTextArea(
      element: HTMLTextAreaElement,
      options: Record<string, unknown>,
    ): CodeMirrorEditor;
  };

  export default CodeMirror;
}
