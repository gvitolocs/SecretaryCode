import { BrowserWindow, Menu, MenuItem } from "electron"
import type { MenuItemConstructorOptions } from "electron"
import {
  DESKTOP_MENU,
  desktopMenuKey,
  desktopMenuVisible,
  desktopMenuWithExtensions,
  type DesktopMenu,
  type DesktopMenuEntry,
  type DesktopMenuRole,
} from "@opencode/app/desktop-menu"
import { MenuCommandTriggered } from "../../shared/ipc-rpc/events"
import { emitIpcEvent } from "../ipc-events"
import { APP_NAME } from "../constants"

import { runDesktopMenuAction } from "./menu-actions"
import { nativeT } from "./translations"
import { hasFocusedImage, previewFocusedImage } from "../secretary/image-viewer"
import { openRecorder } from "../secretary/recorder"
import { focusMode } from "../secretary/focus-mode"
import recorderCopy from "../../renderer/secretary-recorder/en.json"

type Deps = {
  trigger: (id: string) => void
  installCli: () => void
  createWindow: () => void
  openExternal: (url: string) => void
  relaunch: () => void
}

/** A GUI extension's contribution to the native menu, already translated by the extension. */
export type MenubarEntry = {
  readonly menu: string
  readonly id: string
  readonly label: string
  /** A built-in item's command, action, or role, or another contribution's id. */
  readonly after?: string
  enabled(): boolean
  run(): void
}

let menubar: () => readonly MenubarEntry[] = () => []

let installed: Deps | undefined

// View → Exit Focus in the installed menu, enabled only while the window is in focus mode.
let exitFocus: MenuItem | undefined
focusMode.subscribe((on) => {
  if (exitFocus) exitFocus.enabled = on
})

/** Contributions are read on every build; setting a provider rebuilds an installed menu. */
export function setMenubarProvider(provider: () => readonly MenubarEntry[]) {
  menubar = provider
  refreshMenu()
}

/** Rebuilds an installed menu after its contributions changed. */
export function refreshMenu() {
  if (installed) createMenu(installed)
}

export function createMenu(deps: Deps) {
  installed = deps

  if (process.platform !== "darwin") return

  const extra = menubar()

  const template = DESKTOP_MENU.filter((menu) => desktopMenuVisible(menu, "macos")).map((menu) =>
    nativeMenu(
      menu,
      extra.filter((item) => item.menu === menu.id),
      deps,
    ),
  )

  const built = Menu.buildFromTemplate(template)
  built.append(new MenuItem({ label: "Lucina", submenu: [
    // The recorder registers ⌥⌘R globally so it works from any app; the menu only shows it.
    { label: recorderCopy.menuRecord, accelerator: "Alt+CmdOrCtrl+R", registerAccelerator: false, click: () => void openRecorder() },
  ] }))

  // Electron freezes a built item's state; contributions re-read theirs whenever a menu opens.
  const refresh = () =>
    extra.forEach((item) => {
      const target = built.getMenuItemById(item.id)

      if (target) target.enabled = item.enabled()
    })

  if (extra.length) built.items.forEach((item) => item.submenu?.on("menu-will-show", refresh))
  const windowMenu = built.items.find((item) => item.role === "windowMenu")?.submenu
  const preview = new MenuItem({
    label: nativeT("desktop.imageViewer.preview"),
    accelerator: "CommandOrControl+Shift+P",
    registerAccelerator: false,
    enabled: hasFocusedImage(),
    click: previewFocusedImage,
  })
  windowMenu?.append(preview)
  windowMenu?.on("menu-will-show", () => {
    preview.enabled = hasFocusedImage()
  })
  // ⌥⌘F (⌃⌘F is View → Toggle Full Screen's) is caught before the page while focus mode is on (panel.ts), so a canvas
  // capturing keys cannot swallow it; the menu only shows it.
  exitFocus = new MenuItem({
    label: nativeT("desktop.menu.exitFocus"),
    accelerator: "Alt+Cmd+F",
    registerAccelerator: false,
    enabled: focusMode.active(),
    click: () => focusMode.exit("menu"),
  })
  const viewMenu = built.getMenuItemById("view")?.submenu
  viewMenu?.append(exitFocus)
  viewMenu?.on("menu-will-show", () => {
    if (exitFocus) exitFocus.enabled = focusMode.active()
  })
  Menu.setApplicationMenu(built)
}

export function sendMenuCommand(win: BrowserWindow, id: string) {
  emitIpcEvent(win.webContents, new MenuCommandTriggered({ id }))
}

function nativeMenu(menu: DesktopMenu, extra: readonly MenubarEntry[], deps: Deps): MenuItemConstructorOptions {
  if (menu.role && !extra.length) return { role: nativeRole(menu.role), label: nativeT(menu.labelKey) }

  const items = desktopMenuWithExtensions(
    (menu.items ?? [])
      .filter((entry) => desktopMenuVisible(entry, "macos"))
      .map((entry) => ({ key: desktopMenuKey(entry), entry })),
    extra,
  )

  return {
    ...(menu.role ? { role: nativeRole(menu.role) } : {}),
    id: menu.id,
    label: nativeT(menu.labelKey),
    submenu: items.map((item) => {
      const entry = item.entry

      if ("menu" in entry)
        return { id: entry.id, label: entry.label, enabled: entry.enabled(), click: () => entry.run() }

      return nativeItem(entry, deps)
    }),
  }
}

function nativeItem(entry: DesktopMenuEntry, deps: Deps): MenuItemConstructorOptions {
  if (entry.type === "separator") return { type: "separator" }

  if (entry.role)
    return { role: nativeRole(entry.role), label: entry.labelKey ? nativeT(entry.labelKey) : appRoleLabel(entry.role) }

  const item: MenuItemConstructorOptions = {
    label: entry.labelKey ? nativeT(entry.labelKey) : undefined,
    accelerator: entry.accelerator?.macos,
  }

  if (entry.command) {
    const command = entry.command
    item.click = () => deps.trigger(command)
  }

  if (entry.action) {
    const action = entry.action
    item.click = () =>
      runDesktopMenuAction(BrowserWindow.getFocusedWindow(), action, {
        installCli: deps.installCli,
        createWindow: deps.createWindow,
        relaunch: deps.relaunch,
      })
  }

  if (entry.href) {
    const href = entry.href
    item.click = () => deps.openExternal(href)
  }

  return item
}

function appRoleLabel(role: DesktopMenuRole) {
  // Electron takes these three labels from app.name, which is the keychain name, not the display name.
  if (role === "about") return `About ${APP_NAME}`
  if (role === "hide") return `Hide ${APP_NAME}`
  if (role === "quit") return `Quit ${APP_NAME}`
}

function nativeRole(role: DesktopMenuRole) {
  return role as NonNullable<MenuItemConstructorOptions["role"]>
}
