const raw = import.meta.env.OPENCODE_CHANNEL

export type AppChannel = "local" | "dev" | "beta" | "prod"

/** Read here so the names resolve in modules that must not import Electron, such as the native translations. */
export const CHANNEL: AppChannel = raw === "local" || raw === "dev" || raw === "beta" || raw === "prod" ? raw : "dev"

/** Shown in Launchpad, the Dock, the menu bar, Finder and the macOS permission dialogs. */
export const DISPLAY_NAMES: Record<AppChannel, string> = {
  local: "Secretary Dev",
  dev: "Secretary Dev",
  beta: "Secretary Beta",
  prod: "Secretary",
}

/**
 * Never change these values. Electron names the macOS keychain item holding the safeStorage key
 * "<value> Safe Storage" after the `app.setName(...)` argument, and the saved sign-in token and the cookie
 * store are encrypted with that key — a new value here makes both unreadable and signs the owner out.
 */
export const KEYCHAIN_NAMES: Record<AppChannel, string> = {
  local: "Secretary Code Dev",
  dev: "Secretary Code Dev",
  beta: "Secretary Code Beta",
  prod: "Secretary Code",
}
