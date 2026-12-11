/** Debug console: a command registry (pure, testable) and a small DOM console opened with the backtick key. */

export type CommandFn = (args: string[]) => string;

interface Command {
  help: string;
  fn: CommandFn;
}

export class CommandRegistry {
  private readonly commands = new Map<string, Command>();
  /** Commands run so far (help aside): a run that used any doesn't count toward unlocks. */
  execCount = 0;

  constructor() {
    this.register('help', 'list commands', () =>
      [...this.commands.entries()].map(([name, c]) => `${name.padEnd(8)} ${c.help}`).join('\n'),
    );
  }

  register(name: string, help: string, fn: CommandFn): void {
    this.commands.set(name, { help, fn });
  }

  exec(line: string): string {
    const parts = line.trim().split(/\s+/).filter(Boolean);
    const name = parts.shift();
    if (!name) return '';
    const cmd = this.commands.get(name.toLowerCase());
    if (!cmd) return `unknown command "${name}". Type help.`;
    if (name.toLowerCase() !== 'help') this.execCount++;
    try {
      return cmd.fn(parts);
    } catch (err) {
      return `error: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
}

export class DebugConsole {
  private readonly root: HTMLElement | null;
  private readonly log: HTMLElement | null;
  private readonly input: HTMLInputElement | null;
  private readonly history: string[] = [];
  private historyIdx = 0;
  isOpen = false;

  constructor(
    private readonly registry: CommandRegistry,
    private readonly onToggle: (open: boolean) => void,
  ) {
    this.root = document.getElementById('console');
    this.log = document.getElementById('console-log');
    this.input = document.getElementById('console-input') as HTMLInputElement | null;
    this.input?.addEventListener('keydown', this.onKey);
  }

  destroy(): void {
    this.input?.removeEventListener('keydown', this.onKey);
    this.setOpen(false);
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.root?.classList.toggle('open', open);
    if (open) {
      if (this.input) this.input.value = '';
      globalThis.setTimeout(() => this.input?.focus(), 0);
      if (this.log && !this.log.textContent) this.print('Emberfall debug console. Type help.');
    } else {
      this.input?.blur();
    }
    this.onToggle(open);
  }

  print(text: string): void {
    if (!this.log || !text) return;
    this.log.textContent += (this.log.textContent ? '\n' : '') + text;
    this.log.scrollTop = this.log.scrollHeight;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Backquote' || e.code === 'Escape') {
      e.preventDefault();
      this.setOpen(false);
      return;
    }
    if (e.code === 'ArrowUp' && this.history.length) {
      this.historyIdx = Math.max(0, this.historyIdx - 1);
      if (this.input) this.input.value = this.history[this.historyIdx] ?? '';
      e.preventDefault();
    } else if (e.code === 'ArrowDown' && this.history.length) {
      this.historyIdx = Math.min(this.history.length, this.historyIdx + 1);
      if (this.input) this.input.value = this.history[this.historyIdx] ?? '';
      e.preventDefault();
    } else if (e.code === 'Enter' && this.input) {
      const line = this.input.value;
      this.input.value = '';
      if (!line.trim()) return;
      this.history.push(line);
      this.historyIdx = this.history.length;
      this.print(`> ${line}`);
      this.print(this.registry.exec(line));
    }
    e.stopPropagation();
  };
}
