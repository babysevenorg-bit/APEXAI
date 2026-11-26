import path from 'node:path';
import { app, BrowserWindow, Menu, Tray, nativeImage } from 'electron';

let tray: Tray | undefined;

function loadTrayIcon() {
  const candidates = [
    path.join(app.getAppPath(), 'assets', 'icons', 'icon.png'),
    path.join(app.getAppPath(), 'build', 'client', 'favicon.ico'),
    path.join(process.cwd(), 'assets', 'icons', 'icon.png'),
  ];

  for (const candidate of candidates) {
    const image = nativeImage.createFromPath(candidate);

    if (!image.isEmpty()) {
      return image;
    }
  }

  return nativeImage.createEmpty();
}

export function getApexTray() {
  return tray;
}

export function setupTray(getWindow: () => BrowserWindow | undefined, onQuit: () => void) {
  if (tray) {
    return tray;
  }

  tray = new Tray(loadTrayIcon());
  tray.setToolTip('Apex by Spyro Companies');

  const rebuildMenu = () => {
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: 'Open Apex',
          click: () => {
            const win = getWindow();

            if (win) {
              if (win.isMinimized()) {
                win.restore();
              }

              win.show();
              win.focus();
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Quit Apex',
          click: onQuit,
        },
      ]),
    );
  };

  rebuildMenu();
  tray.on('click', () => {
    const win = getWindow();

    if (win) {
      if (win.isMinimized()) {
        win.restore();
      }

      win.show();
      win.focus();
    }
  });

  return tray;
}

export function destroyTray() {
  tray?.destroy();
  tray = undefined;
}
