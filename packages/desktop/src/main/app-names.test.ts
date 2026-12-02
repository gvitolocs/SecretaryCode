import { expect, test } from "bun:test"
import { DISPLAY_NAMES, KEYCHAIN_NAMES } from "./app-names"

// KEYCHAIN_NAMES values are the names of existing macOS keychain items, so a changed value here is a
// lost sign-in on the owner's Mac. Any new channel must add both names deliberately.
const channels = [
  { channel: "local", display: "Secretary Dev", keychain: "Secretary Code Dev" },
  { channel: "dev", display: "Secretary Dev", keychain: "Secretary Code Dev" },
  { channel: "beta", display: "Secretary Beta", keychain: "Secretary Code Beta" },
  { channel: "prod", display: "Secretary", keychain: "Secretary Code" },
] as const

test.each(channels)("channel names for $channel", ({ channel, display, keychain }) => {
  expect(DISPLAY_NAMES[channel]).toBe(display)
  expect(KEYCHAIN_NAMES[channel]).toBe(keychain)
})

test("the visible name is never the keychain name", () => {
  for (const { channel } of channels) {
    expect(DISPLAY_NAMES[channel]).not.toBe(KEYCHAIN_NAMES[channel])
    expect(DISPLAY_NAMES[channel]).not.toContain("Code")
  }
})
