/** Where VS Code has it: the same key is "ò" in Italy and "`" elsewhere. */
export const isTerminalKey = ({ key, ctrlKey, shiftKey, altKey, metaKey }: KeyboardEvent) =>
  ctrlKey && !shiftKey && !altKey && !metaKey && (key.toLowerCase() === 'ò' || key === '`')

/** Whether the keyboard is in a terminal. */
export const inTerminal = (element: EventTarget | null = document.activeElement) =>
  element instanceof Element && element.closest('.terminal-panel') !== null
