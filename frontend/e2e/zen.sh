#!/bin/sh
# Launches the Zen browser Flatpak for Playwright (WebDriver BiDi, channel "moz-firefox").
# /tmp is shared so Zen can read the temporary profile Playwright creates there.
exec flatpak run --filesystem=/tmp --env=MOZ_CRASHREPORTER_DISABLE=1 app.zen_browser.zen "$@"
