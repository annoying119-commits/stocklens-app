// electron mock for jest (indicators.ts doesn't import electron directly, but just in case)
export const ipcMain = {
  handle: jest.fn(),
};
export const app = {};
export const BrowserWindow = jest.fn();
