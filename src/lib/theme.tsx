'use client'

import { createContext, useContext, useEffect, useState } from 'react'

export type ThemeColor = 'green' | 'blue' | 'purple' | 'orange' | 'red' | 'teal'

interface ThemeConfig {
  name: string
  color: ThemeColor
  primary: string        // Main brand color (e.g., #05264e)
  primaryHover: string   // Darker version for hover (e.g., #3c65f5)
  primaryLight: string   // Very light bg tint (e.g., #eff2fb)
  primaryMedium: string  // Medium tint for badges/bg (e.g., #e0e6f7)
  primaryRing: string    // Ring/focus color (e.g., #3c65f5)
  sidebar: string        // Sidebar background (dark)
  sidebarHover: string   // Sidebar item hover
  sidebarActive: string  // Sidebar active indicator
  gradient: string       // Gradient from primary
  swatch: string         // Small preview swatch hex
  accent?: string        // Accent color (e.g., #3c65f5 for orange)
  accentHover?: string   // Accent hover color
  accentLight?: string   // Accent light bg tint
  accentRing?: string    // Accent ring/focus color
}

export const themes: Record<ThemeColor, ThemeConfig> = {
  green: {
    name: '3Boxes Green',
    color: 'green',
    primary: '#05264e',
    primaryHover: '#3c65f5',
    primaryLight: '#eff2fb',
    primaryMedium: '#e0e6f7',
    primaryRing: '#3c65f5',
    sidebar: '#05264e',
    sidebarHover: '#0d3355',
    sidebarActive: '#3c65f5',
    gradient: 'linear-gradient(135deg, #05264e 0%, #3c65f5 100%)',
    swatch: '#05264e',
    accent: '#3c65f5',
    accentHover: '#05264e',
    accentLight: '#eff2fb',
    accentRing: '#3c65f5',
  },
  blue: {
    name: 'Ocean Blue',
    color: 'blue',
    primary: '#05264e',
    primaryHover: '#3c65f5',
    primaryLight: '#eff2fb',
    primaryMedium: '#e0e6f7',
    primaryRing: '#3c65f5',
    sidebar: '#05264e',
    sidebarHover: '#0d3355',
    sidebarActive: '#3c65f5',
    gradient: 'linear-gradient(135deg, #05264e 0%, #3c65f5 100%)',
    swatch: '#05264e',
  },
  purple: {
    name: 'Royal Purple',
    color: 'purple',
    primary: '#05264e',
    primaryHover: '#3c65f5',
    primaryLight: '#eff2fb',
    primaryMedium: '#e0e6f7',
    primaryRing: '#3c65f5',
    sidebar: '#05264e',
    sidebarHover: '#0d3355',
    sidebarActive: '#3c65f5',
    gradient: 'linear-gradient(135deg, #05264e 0%, #3c65f5 100%)',
    swatch: '#05264e',
  },
  orange: {
    name: '3Boxes Orange',
    color: 'orange',
    primary: '#05264e',
    primaryHover: '#3c65f5',
    primaryLight: '#eff2fb',
    primaryMedium: '#e0e6f7',
    primaryRing: '#3c65f5',
    sidebar: '#05264e',
    sidebarHover: '#0d3355',
    sidebarActive: '#3c65f5',
    gradient: 'linear-gradient(135deg, #05264e 0%, #3c65f5 100%)',
    swatch: '#05264e',
  },
  red: {
    name: 'Crimson Red',
    color: 'red',
    primary: '#05264e',
    primaryHover: '#3c65f5',
    primaryLight: '#eff2fb',
    primaryMedium: '#e0e6f7',
    primaryRing: '#3c65f5',
    sidebar: '#05264e',
    sidebarHover: '#0d3355',
    sidebarActive: '#3c65f5',
    gradient: 'linear-gradient(135deg, #05264e 0%, #3c65f5 100%)',
    swatch: '#05264e',
  },
  teal: {
    name: 'Ocean Teal',
    color: 'teal',
    primary: '#05264e',
    primaryHover: '#3c65f5',
    primaryLight: '#eff2fb',
    primaryMedium: '#e0e6f7',
    primaryRing: '#3c65f5',
    sidebar: '#05264e',
    sidebarHover: '#0d3355',
    sidebarActive: '#3c65f5',
    gradient: 'linear-gradient(135deg, #05264e 0%, #3c65f5 100%)',
    swatch: '#05264e',
  },
}

interface ThemeContextType {
  theme: ThemeConfig
  themeColor: ThemeColor
  setThemeColor: (color: ThemeColor) => void
}

const ThemeContext = createContext<ThemeContextType>({
  theme: themes.green,
  themeColor: 'green',
  setThemeColor: () => {},
})

export function useTheme() {
  return useContext(ThemeContext)
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeColor, setThemeColorState] = useState<ThemeColor>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('3boxes-theme') as ThemeColor | null
      if (saved && themes[saved]) return saved
    }
    return 'green'
  })

  useEffect(() => {
    const root = document.documentElement
    const t = themes[themeColor]

    root.style.setProperty('--theme-primary', t.primary)
    root.style.setProperty('--theme-primary-hover', t.primaryHover)
    root.style.setProperty('--theme-primary-light', t.primaryLight)
    root.style.setProperty('--theme-primary-medium', t.primaryMedium)
    root.style.setProperty('--theme-primary-ring', t.primaryRing)
    root.style.setProperty('--theme-sidebar', t.sidebar)
    root.style.setProperty('--theme-sidebar-hover', t.sidebarHover)
    root.style.setProperty('--theme-sidebar-active', t.sidebarActive)
    root.style.setProperty('--theme-gradient', t.gradient)
    // Accent color (orange from logo for green theme)
    if (t.accent) {
      root.style.setProperty('--theme-accent', t.accent)
      root.style.setProperty('--theme-accent-hover', t.accentHover || t.accent)
      root.style.setProperty('--theme-accent-light', t.accentLight || '#fff8eb')
      root.style.setProperty('--theme-accent-ring', t.accentRing || t.accent)
    }

    localStorage.setItem('3boxes-theme', themeColor)
  }, [themeColor])

  const setThemeColor = (color: ThemeColor) => {
    setThemeColorState(color)
  }

  const theme = themes[themeColor]

  return (
    <ThemeContext.Provider value={{ theme, themeColor, setThemeColor }}>
      {children}
    </ThemeContext.Provider>
  )
}
