/**
 * The game's saves in one place: settings, progress and the saved run, each its own record in the same store.
 * Scenes use this; nothing in the simulation does.
 */
import {
  browserStore,
  clearRecord,
  exportSave,
  importSave,
  loadRecord,
  saveRecord,
  type KeyValueStore,
} from '../core/save';
import { settingsRecord, type Settings } from '../core/settings';
import { runRecord, type RunSave } from '../systems/runSave';
import { metaRecord, type MetaState } from './meta';

export class Saves {
  readonly store: KeyValueStore;
  /** False when the browser won't keep anything (private mode): progress lasts until the tab closes. */
  readonly persistent: boolean;
  settings: Settings;
  meta: MetaState;
  /** Notes about records that couldn't be read (shown once on the title screen). */
  readonly problems: string[] = [];
  private readonly settingsKind;

  constructor(screenShake: number, deadZone: number, store?: KeyValueStore) {
    const b = store ? { store, persistent: true } : browserStore();
    this.store = b.store;
    this.persistent = b.persistent;
    this.settingsKind = settingsRecord(screenShake, deadZone);
    const s = loadRecord(this.store, this.settingsKind);
    const m = loadRecord(this.store, metaRecord);
    this.settings = s.value;
    this.meta = m.value;
    for (const p of [s.problem, m.problem]) if (p) this.problems.push(p);
  }

  saveSettings(): void {
    saveRecord(this.store, this.settingsKind, this.settings);
  }

  saveMeta(): void {
    saveRecord(this.store, metaRecord, this.meta);
  }

  /** The saved run, if there is one and it can be read. */
  loadRun(): RunSave | null {
    const r = loadRecord(this.store, runRecord);
    if (r.problem) this.problems.push(r.problem);
    return r.value;
  }

  saveRun(run: RunSave): void {
    saveRecord(this.store, runRecord, run);
  }

  clearRun(): void {
    clearRecord(this.store, runRecord);
  }

  hasRun(): boolean {
    return this.store.getItem(runRecord.key) !== null;
  }

  exportText(now = new Date()): string {
    return exportSave(this.store, this.kinds(), now);
  }

  /** Replaces everything with an exported file's contents (throws SaveError and changes nothing if it's bad). */
  importText(text: string): void {
    importSave(this.store, this.kinds(), text);
    this.settings = loadRecord(this.store, this.settingsKind).value;
    this.meta = loadRecord(this.store, metaRecord).value;
  }

  /** Settings → Data → Reset all progress: progress and the saved run go; settings stay. */
  resetProgress(): void {
    clearRecord(this.store, metaRecord);
    clearRecord(this.store, runRecord);
    this.meta = loadRecord(this.store, metaRecord).value;
  }

  private kinds(): [typeof metaRecord, typeof this.settingsKind, typeof runRecord] {
    return [metaRecord, this.settingsKind, runRecord];
  }
}
