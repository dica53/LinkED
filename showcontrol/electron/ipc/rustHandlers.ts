import { ipcMain } from 'electron';
import { getRustStatus, restartRustProcess } from '../rustProcess';
import { RUST_GET_STATUS, RUST_RESTART } from './channels';

export function registerRustHandlers(): void {
  ipcMain.handle(RUST_GET_STATUS, () => {
    return getRustStatus();
  });

  ipcMain.handle(RUST_RESTART, () => {
    restartRustProcess();
    return getRustStatus();
  });
}
