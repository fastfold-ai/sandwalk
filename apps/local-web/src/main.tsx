import './lib/random-uuid'
import './index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'

import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx'
import { Toaster } from './components/ui/sonner.tsx'
import { ChatStoreProvider } from './hooks/chat-store-context.tsx'
import { DesktopUpdateProvider } from './hooks/useDesktopUpdate.tsx'
import { installBlockBrowserBackspace } from './lib/block-browser-backspace.ts'
import { isDesktopGlass, isMacDesktopOverlay, platformOS } from './lib/desktop.ts'
import { usesDesktopHashRouter } from './lib/desktop-spa-route.ts'
import { installMotionStallGuard } from './lib/motion-stall-guard.ts'
import { installPerfProbe } from './lib/perf-probe.ts'
import {
  applyAccentColor,
  applyAppFont,
  applyCustomTheme,
  applyDockIcon,
  applyGlassMaterial,
  applyGlassTintStrength,
  applyLiquidGlass,
  applyPalette,
  applyTheme,
  applyUiFontSize,
  getStoredAccentColor,
  getStoredAppFont,
  getStoredCustomTheme,
  getStoredDockIcon,
  getStoredGlassMaterial,
  getStoredGlassTintStrength,
  getStoredLiquidGlass,
  getStoredPalette,
  getStoredTheme,
  getStoredUiFontSize,
  watchSystemTheme
} from './lib/theme.ts'

installPerfProbe()
applyTheme(getStoredTheme())
applyPalette(getStoredPalette())
applyAccentColor(getStoredAccentColor())
applyCustomTheme(getStoredCustomTheme())
applyUiFontSize(getStoredUiFontSize())
applyAppFont(getStoredAppFont())
watchSystemTheme()
installBlockBrowserBackspace()
installMotionStallGuard()

document.documentElement.dataset.platform = platformOS()
if (isMacDesktopOverlay()) {
  document.documentElement.classList.add('sandwalk-mac-overlay')
}
if (isDesktopGlass()) {
  document.documentElement.classList.add(
    'sandwalk-mac-glass',
    'sandwalk-mac-glass-active'
  )
  applyLiquidGlass(getStoredLiquidGlass())
  applyGlassMaterial(getStoredGlassMaterial())
  applyGlassTintStrength(getStoredGlassTintStrength())
}
if (isMacDesktopOverlay()) {
  applyDockIcon(getStoredDockIcon())
}

const Router = usesDesktopHashRouter() ? HashRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <ChatStoreProvider>
        <DesktopUpdateProvider>
          <AppErrorBoundary>
            <App />
          </AppErrorBoundary>
          <Toaster closeButton position="top-center" />
        </DesktopUpdateProvider>
      </ChatStoreProvider>
    </Router>
  </StrictMode>
)
