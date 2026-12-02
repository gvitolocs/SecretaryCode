import { app } from "electron"
import { CHANNEL, DISPLAY_NAMES, KEYCHAIN_NAMES, type AppChannel } from "./app-names"

export { CHANNEL }

export const VERSION = app.isPackaged ? app.getVersion() : (process.env.OPENCODE_VERSION ?? app.getVersion())

const appIDs: Record<AppChannel, string> = {
  local: "app.secretary.code.dev",
  dev: "app.secretary.code.dev",
  beta: "app.secretary.code.beta",
  prod: "app.secretary.code",
}

// Local renderer/server mode keeps the dev application identity.
export const APP_NAME = app.isPackaged ? DISPLAY_NAMES[CHANNEL] : "Secretary Dev"
// Only app.setName takes this: it fixes the name of the Safe Storage keychain item, so unlike the
// display name it must keep the value the owner's keychain was written with.
export const KEYCHAIN_NAME = app.isPackaged ? KEYCHAIN_NAMES[CHANNEL] : "Secretary Code Dev"

export const APP_ID = app.isPackaged ? appIDs[CHANNEL] : "app.secretary.code.dev"
