import { useState, useMemo, useEffect, type JSX } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appsApi } from '../api/apps'
import { monitoringApi } from '../api/monitoring'
import { vpnApi, appVpnApi } from '../api/vpn'
import type { VpnProvider } from '../api/vpn'
import { VpnProviderForm } from '../components/vpn/VpnProviderForm'
import { AppIcon, useIconColors } from '../components/AppIcon'
import { AskAssistantButton } from '../components/assistant/AssistantPanel'
import { OperationQueue } from '../components/OperationQueue'
import { GpuSelectionForm } from '../components/GpuInstallDialog'
import { InstallWizard } from '../components/InstallWizard'
import type { GpuSelection } from '../types'
import { useAuth } from '../contexts/AuthContext'
import { useMonitoring } from '../contexts/MonitoringContext'
import type { AppConfig, AppOperation, AppState, DeploymentRequest } from '../types'
import type { ServiceEndpoint } from '../types/monitoring'

type FilterType = 'all' | 'installed' | 'healthy' | 'unhealthy' | 'available' | 'updates'
type AppsTab = 'catalog' | 'operations'
type CardView = 'cards' | 'compact'

type OperationState = 'installing' | 'updating' | 'deleting' | 'restarting' | 'error'

interface OperationStatus {
  state: OperationState
  message?: string
}

// Helper to convert rgb to rgba
function toRgba(rgb: string, alpha: number): string {
  return rgb.replace('rgb', 'rgba').replace(')', `, ${alpha})`)
}

// Category metadata for display
const categoryInfo: Record<string, { label: string; icon: JSX.Element; description: string }> = {
  'media-manager': {
    label: 'Media Managers',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
      </svg>
    ),
    description: 'Organize and manage your movie and TV show collections'
  },
  'download-client': {
    label: 'Download Clients',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
      </svg>
    ),
    description: 'BitTorrent and Usenet clients for downloading content'
  },
  'media-server': {
    label: 'Media Servers',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2m-2-4h.01M17 16h.01" />
      </svg>
    ),
    description: 'Stream your media library to any device'
  },
  'request-manager': {
    label: 'Request Managers',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    description: 'Allow users to request new content'
  },
  'indexer': {
    label: 'Indexers',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    ),
    description: 'Search and index content from various sources'
  },
  'monitoring': {
    label: 'Monitoring',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    description: 'Metrics, logs, and dashboards'
  },
  'development': {
    label: 'Development',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l-3 3 3 3m8-6l3 3-3 3m-3-9l-2 12" />
      </svg>
    ),
    description: 'Source control, issue tracking, and build automation'
  },
  'system': {
    label: 'System',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    description: 'Core system services'
  }
}

// Default category info for unknown categories
const defaultCategoryInfo = {
  label: 'Other Apps',
  icon: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  ),
  description: 'Additional applications'
}

// Category display order
const categoryOrder = ['media-manager', 'download-client', 'media-server', 'request-manager', 'indexer', 'monitoring', 'development', 'system']

// App Card Component with glass effect
interface AppCardComponentProps {
  app: AppConfig
  isInstalled: boolean
  isHealthy: boolean
  effectiveState: string
  isSelected: boolean
  onInstall: () => void
  onUpdate: () => void
  onDelete: () => void
  onOpen: () => void
  onClick: () => void
  updateAvailable: boolean
  isOperationPending: boolean
  canInstall: boolean
  canDelete: boolean
  /** False when the user's roles do not grant access to this app. */
  canOpen: boolean
  compact?: boolean
}

function AppCardComponent({
  app,
  isInstalled,
  isHealthy,
  effectiveState,
  isSelected,
  onInstall,
  onUpdate,
  onDelete,
  onOpen,
  onClick,
  updateAvailable,
  isOperationPending,
  canInstall,
  canDelete,
  canOpen,
  compact = false
}: AppCardComponentProps) {
  const colors = useIconColors(app.name)
  const displayColors = colors.length > 0
    ? colors
    : ['rgb(99, 102, 241)', 'rgb(14, 165, 233)', 'rgb(148, 163, 184)']

  // Create iOS-style glass effect with multiple color gradients
  const glassStyle: React.CSSProperties = {}

  if (displayColors.length >= 3) {
    glassStyle.background = `
      radial-gradient(ellipse at 0% 0%, ${toRgba(displayColors[0], colors.length > 0 ? 0.15 : 0.1)} 0%, transparent 50%),
      radial-gradient(ellipse at 100% 0%, ${toRgba(displayColors[1], colors.length > 0 ? 0.12 : 0.08)} 0%, transparent 50%),
      radial-gradient(ellipse at 50% 100%, ${toRgba(displayColors[2], colors.length > 0 ? 0.1 : 0.07)} 0%, transparent 60%)
    `
  } else if (displayColors.length === 2) {
    glassStyle.background = `
      radial-gradient(ellipse at 0% 0%, ${toRgba(displayColors[0], 0.15)} 0%, transparent 50%),
      radial-gradient(ellipse at 100% 100%, ${toRgba(displayColors[1], 0.12)} 0%, transparent 50%)
    `
  } else if (displayColors.length === 1) {
    glassStyle.background = `
      radial-gradient(ellipse at 0% 0%, ${toRgba(displayColors[0], 0.12)} 0%, transparent 50%),
      radial-gradient(ellipse at 100% 100%, ${toRgba(displayColors[0], 0.08)} 0%, transparent 50%)
    `
  }

  const primaryColor = displayColors[0]
  const baseShadow = primaryColor
    ? `0 2px 8px ${toRgba(primaryColor, colors.length > 0 ? 0.1 : 0.07)}`
    : undefined
  const hoverShadow = primaryColor
    ? `0 8px 24px ${toRgba(primaryColor, colors.length > 0 ? 0.2 : 0.14)}, 0 0 0 1px ${toRgba(primaryColor, colors.length > 0 ? 0.15 : 0.1)}`
    : undefined

  const categoryLabel = categoryInfo[app.category || 'other']?.label || app.category?.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())

  const selectedShadow = primaryColor
    ? `0 8px 24px ${toRgba(primaryColor, colors.length > 0 ? 0.25 : 0.16)}, 0 0 0 2px ${toRgba(primaryColor, colors.length > 0 ? 0.3 : 0.16)}`
    : '0 8px 24px rgba(59,130,246,0.15), 0 0 0 2px rgba(59,130,246,0.2)'

  const cardClassName = `group relative bg-white dark:bg-gray-800/90 rounded-xl border backdrop-blur-sm transition-all duration-200 overflow-hidden cursor-pointer ${
    compact ? 'hover:-translate-y-0.5' : 'hover:-translate-y-1'
  } ${
    isSelected
      ? `border-blue-400/60 dark:border-blue-500/40 ${compact ? '-translate-y-0.5' : '-translate-y-1'}`
      : 'border-gray-200/60 dark:border-gray-700/60'
  }`
  const cardStyle: React.CSSProperties = {
    ...glassStyle,
    boxShadow: isSelected ? selectedShadow : baseShadow,
  }
  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isSelected && hoverShadow) {
      e.currentTarget.style.boxShadow = hoverShadow
    }
  }
  const handleMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isSelected) {
      e.currentTarget.style.boxShadow = baseShadow || ''
    }
  }
  const statusBar = (isInstalled || app.is_system) && (
    <div
      className={`h-1 w-full ${
        effectiveState === 'installing' || effectiveState === 'updating' || effectiveState === 'deleting' || effectiveState === 'restarting'
          ? 'bg-gradient-to-r from-blue-400 via-blue-500 to-blue-400 animate-pulse'
          : effectiveState === 'error'
          ? 'bg-red-500'
          : isHealthy
          ? 'bg-green-500'
          : 'bg-yellow-500'
      }`}
    />
  )

  // Compact view: same glass card, one row high. Open or Install stays on the
  // card; everything else is in the detail panel.
  if (compact) {
    const busy = effectiveState === 'installing' || effectiveState === 'updating' || effectiveState === 'deleting' || effectiveState === 'restarting' || effectiveState === 'loading'
    const busyText = effectiveState === 'updating' ? 'Updating' : effectiveState === 'installing' ? 'Installing' : effectiveState === 'restarting' ? 'Restarting' : effectiveState === 'deleting' ? 'Removing' : 'Loading'
    const iconButton = 'w-9 h-9 flex items-center justify-center rounded-lg transition-colors shadow-sm'

    let status: JSX.Element
    if (busy) {
      status = <><span className="w-1.5 h-1.5 flex-shrink-0 rounded-full bg-blue-500 animate-pulse" />{busyText}…</>
    } else if (effectiveState === 'error') {
      status = <><span className="w-1.5 h-1.5 flex-shrink-0 rounded-full bg-red-500" /><span className="text-red-500 dark:text-red-400">Error</span></>
    } else if (effectiveState === 'installed') {
      status = <><span className={`w-1.5 h-1.5 flex-shrink-0 rounded-full ${isHealthy ? 'bg-green-500' : 'bg-yellow-500'}`} />{isHealthy ? 'Healthy' : 'Unhealthy'}{app.is_system && ' · System'}</>
    } else if (app.is_system) {
      status = <>System</>
    } else {
      status = <span className="truncate">{app.description}</span>
    }

    let action: JSX.Element | null = null
    if (busy) {
      action = (
        <button disabled aria-label={`${busyText} ${app.display_name}`} className={`${iconButton} bg-gray-100 dark:bg-gray-700/50 text-gray-400 cursor-not-allowed`}>
          <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      )
    } else if (effectiveState === 'installed' && app.is_browseable && canOpen) {
      action = (
        <button onClick={onOpen} aria-label={`Open ${app.display_name}`} title="Open" className={`${iconButton} bg-blue-600 hover:bg-blue-500 text-white`}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
          </svg>
        </button>
      )
    } else if (!app.is_system && canInstall && (effectiveState === 'idle' || effectiveState === 'error')) {
      action = (
        <button onClick={onInstall} aria-label={`${effectiveState === 'error' ? 'Retry install' : 'Install'} ${app.display_name}`} title={effectiveState === 'error' ? 'Retry install' : 'Install'}
          className={`${iconButton} bg-white/80 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white hover:border-blue-600`}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        </button>
      )
    }

    return (
      <div className={cardClassName} style={cardStyle} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave} onClick={onClick}>
        {statusBar}
        <div className="p-3 flex items-center gap-3">
          <div className="relative flex-shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
            <AppIcon appName={app.name} size={44} className="rounded-xl shadow-lg" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-gray-900 dark:text-white truncate">{app.display_name}</h3>
              {updateAvailable && effectiveState === 'installed' && (
                <span className="flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">Update</span>
              )}
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 truncate">{status}</p>
          </div>
          {action && <div className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>{action}</div>}
        </div>
      </div>
    )
  }

  return (
    <div
      className={cardClassName}
      style={cardStyle}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
    >
      {/* Status indicator bar at top */}
      {statusBar}

      <div className="p-5">
        <div className="flex items-start gap-4">
          {/* Icon with glow effect */}
          <div className="relative flex-shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
            <AppIcon appName={app.name} size={56} className="rounded-xl shadow-lg" />
            {primaryColor && (
              <div
                className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 -z-10 blur-xl"
                style={{ background: toRgba(primaryColor, colors.length > 0 ? 0.4 : 0.25) }}
              />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white truncate group-hover:text-gray-700 dark:group-hover:text-gray-100 transition-colors">
                  {app.display_name}
                </h3>
                <span className="text-xs text-gray-500 dark:text-gray-400">{categoryLabel}</span>
              </div>

              {/* Status badges */}
              <div className="flex items-center gap-1 flex-shrink-0">
                {app.is_system && (
                  <span className="inline-flex items-center gap-1 bg-purple-500/20 text-purple-500 dark:text-purple-400 text-xs px-2 py-0.5 rounded-full">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    System
                  </span>
                )}
                {!app.is_system && effectiveState === 'installed' && (
                  <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${
                    isHealthy
                      ? 'bg-green-500/20 text-green-600 dark:text-green-400'
                      : 'bg-yellow-500/20 text-yellow-600 dark:text-yellow-400'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isHealthy ? 'bg-green-500' : 'bg-yellow-500'}`}></span>
                    {isHealthy ? 'Healthy' : 'Unhealthy'}
                  </span>
                )}
                {effectiveState === 'loading' && (
                  <span className="inline-flex items-center gap-1 bg-gray-500/20 text-gray-500 dark:text-gray-400 text-xs px-2 py-0.5 rounded-full animate-pulse">
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full"></span>
                    Loading
                  </span>
                )}
                {effectiveState === 'installing' && (
                  <span className="inline-flex items-center gap-1 bg-blue-500/20 text-blue-500 dark:text-blue-400 text-xs px-2 py-0.5 rounded-full animate-pulse">
                    <span className="w-1.5 h-1.5 bg-blue-400 rounded-full"></span>
                    Installing
                  </span>
                )}
                {effectiveState === 'updating' && (
                  <span className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-500 dark:text-emerald-400 text-xs px-2 py-0.5 rounded-full animate-pulse">
                    <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full"></span>
                    Updating
                  </span>
                )}
                {effectiveState === 'deleting' && (
                  <span className="inline-flex items-center gap-1 bg-red-500/20 text-red-500 dark:text-red-400 text-xs px-2 py-0.5 rounded-full animate-pulse">
                    <span className="w-1.5 h-1.5 bg-red-400 rounded-full"></span>
                    Removing
                  </span>
                )}
                {effectiveState === 'restarting' && (
                  <span className="inline-flex items-center gap-1 bg-blue-500/20 text-blue-500 dark:text-blue-400 text-xs px-2 py-0.5 rounded-full animate-pulse">
                    <span className="w-1.5 h-1.5 bg-blue-400 rounded-full"></span>
                    Restarting
                  </span>
                )}
                {effectiveState === 'error' && (
                  <span className="inline-flex items-center gap-1 bg-red-500/20 text-red-500 dark:text-red-400 text-xs px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 bg-red-400 rounded-full"></span>
                    Error
                  </span>
                )}
              </div>
            </div>

            <p className="text-sm text-gray-600 dark:text-gray-400 mt-2 line-clamp-2">{app.description}</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2 mt-4" onClick={(e) => e.stopPropagation()}>
          {effectiveState === 'loading' ? (
            <button
              disabled
              className="w-full bg-gray-100 dark:bg-gray-700/50 cursor-not-allowed text-gray-500 dark:text-gray-400 text-sm font-medium py-2.5 px-4 rounded-lg"
            >
              Loading...
            </button>
          ) : effectiveState === 'installed' ? (
            <>
              {app.is_browseable && canOpen && (
                <button
                  onClick={onOpen}
                  className="flex-1 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                  Open
                </button>
              )}
              {updateAvailable && canInstall && (
                <button
                  onClick={onUpdate}
                  disabled={isOperationPending}
                  className={`${!(app.is_browseable && canOpen) && app.is_system ? 'w-full' : 'flex-1'} bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:cursor-not-allowed text-white disabled:text-gray-500 text-sm font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2`}
                >
                  Update
                </button>
              )}
              {!app.is_system && canDelete && (
                <button
                  onClick={onDelete}
                  disabled={isOperationPending}
                  className={`${!(app.is_browseable && canOpen) ? 'w-full' : ''} bg-gray-100 dark:bg-gray-700/50 hover:bg-red-600 disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:cursor-not-allowed text-gray-600 dark:text-gray-300 hover:text-white text-sm font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2`}
                  title="Uninstall"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  {!(app.is_browseable && canOpen) && 'Uninstall'}
                </button>
              )}
            </>
          ) : app.is_system && (effectiveState === 'idle' || effectiveState === 'error') ? (
            /* install-options refuses every kubarr.io/system chart, so an
               Install button here can only open a wizard that fails to load.
               The installer owns these releases. */
            <button disabled className="w-full cursor-not-allowed rounded-lg bg-gray-100 px-4 py-2.5 text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-400">
              Installed by the Kubarr installer
            </button>
          ) : canInstall && (effectiveState === 'idle' || effectiveState === 'error') ? (
            <button
              onClick={onInstall}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              {effectiveState === 'error' ? 'Retry Install' : 'Install'}
            </button>
          ) : (effectiveState === 'idle' || effectiveState === 'error') ? (
            <button disabled className="w-full rounded-lg bg-gray-100 px-4 py-2.5 text-sm text-gray-500 dark:bg-gray-800">Requires apps.install permission</button>
          ) : (
            <button
              disabled
              className="w-full bg-gray-100 dark:bg-gray-700/50 cursor-not-allowed text-gray-500 dark:text-gray-400 text-sm font-medium py-2.5 px-4 rounded-lg"
            >
              {effectiveState === 'updating' ? 'Updating...' : effectiveState === 'installing' ? 'Installing...' : effectiveState === 'restarting' ? 'Restarting...' : 'Removing...'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function AppStorageInfo({ app }: { app: AppConfig }) {
  const { data: options, isLoading } = useQuery({
    queryKey: ['apps', 'install-options', app.name],
    queryFn: () => appsApi.getInstallOptions(app.name),
    enabled: !app.is_system,
    retry: false,
    staleTime: 30000,
  })

  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
        <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7a8 3 0 1116 0v10a8 3 0 11-16 0V7zm16 5a8 3 0 01-16 0m16 5a8 3 0 01-16 0" />
        </svg>
        Storage
      </h3>

      <div className="rounded-lg bg-gray-50 p-4 dark:bg-gray-800/50">
        {app.is_system ? <p className="text-sm text-gray-500">System storage is managed separately.</p>
          : isLoading ? <p className="text-sm text-gray-500">Loading chart storage defaults…</p>
          : options ? <div className="space-y-3 text-sm">
              <p className="text-xs text-gray-500">{options.saved_storage ? `Saved desired settings (original chart ${options.saved_chart_version}); a failed operation may not have applied them.` : `Chart ${options.chart_version} defaults; an installed release may use different values.`}</p>
              <p>Shared NFS claim: <code>media-data</code></p>
              {(options.saved_storage?.mounts ?? options.mounts)?.map(mount => <p key={mount.name}><strong>{mount.name}</strong>: <code>{mount.source}</code> → <code>{mount.target}</code> ({mount.mode})</p>)}
              {Object.entries(options.workloads).map(([name, defaults]) => <div key={name}><strong>{name}</strong>{(options.saved_storage?.workloads?.[name]?.mounts ?? defaults).map(mount => <p key={mount.name}><code>{mount.source}</code> → <code>{mount.target}</code> ({mount.mode})</p>)}</div>)}
              {(options.saved_storage?.config ?? options.config) && <p>Private config: {(options.saved_storage?.config ?? options.config)!.create ? `${(options.saved_storage?.config ?? options.config)!.size} RWO claim` : (options.saved_storage?.config ?? options.config)!.existing_claim}</p>}
              {options.mounts?.length === 0 && Object.keys(options.workloads).length === 0 && <p>No shared NFS mounts by default.</p>}
            </div>
          : <p className="text-sm text-gray-500">Chart storage defaults unavailable. Refresh the catalog to review install options.</p>}
      </div>
    </div>
  )
}

function internalEndpointUrl(endpoint: ServiceEndpoint) {
  const host = `${endpoint.name}.${endpoint.namespace}.svc.cluster.local`
  const path = endpoint.base_path || endpoint.landing_path || ''
  if (endpoint.port === 5432) return `postgresql://${host}:${endpoint.port}`
  return `http://${host}:${endpoint.port}${path}`
}

function AppInternalEndpoints({ app, namespace, enabled }: { app: AppConfig; namespace: string; enabled: boolean }) {
  const { data: endpoints, isLoading } = useQuery({
    queryKey: ['app-internal-endpoints', app.name, namespace],
    queryFn: () => monitoringApi.getEndpoints(app.name, namespace),
    enabled,
    staleTime: 15000,
  })

  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
        <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 010 5.656l-3 3a4 4 0 01-5.656-5.656l1.5-1.5m10.656.656l1.5-1.5a4 4 0 00-5.656-5.656l-3 3" />
        </svg>
        Internal Endpoint
      </h3>

      <div className="rounded-lg bg-gray-50 p-4 dark:bg-gray-800/50">
        {isLoading ? (
          <div className="h-10 rounded-md bg-white dark:bg-gray-900/70 animate-pulse" />
        ) : endpoints && endpoints.length > 0 ? (
          <div className="space-y-2">
            {endpoints.map((endpoint) => (
              <div key={`${endpoint.name}-${endpoint.port}`} className="rounded-md bg-white px-3 py-2 dark:bg-gray-900/70">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-gray-900 dark:text-white">{endpoint.name}</span>
                  <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    {endpoint.service_type}:{endpoint.port}
                  </span>
                </div>
                <code className="mt-1 block break-all text-xs text-gray-500 dark:text-gray-400">{internalEndpointUrl(endpoint)}</code>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">No internal service endpoint exposed.</p>
        )}
      </div>
    </div>
  )
}

// App Detail Panel (right sidebar)
interface AppDetailPanelProps {
  app: AppConfig | null
  namespace: string
  isInstalled: boolean
  isHealthy: boolean
  effectiveState: string
  onInstall: () => void
  onUpdate: () => void
  onChangeGpu: (gpu: GpuSelection | null) => void
  onDelete: () => void
  onRestart: () => void
  onOpen: () => void
  updateAvailable: boolean
  currentVersion?: string | null
  newVersion?: string | null
  autoUpdate?: boolean
  updateKind?: AppState['available_update_kind']
  isOperationPending: boolean
  onVpnChangeQueued: () => void
}

function AppDetailPanel({
  app,
  namespace,
  isInstalled,
  isHealthy,
  effectiveState,
  onInstall,
  onUpdate,
  onChangeGpu,
  onDelete,
  onRestart,
  onOpen,
  updateAvailable,
  currentVersion,
  newVersion,
  autoUpdate = true,
  updateKind = null,
  isOperationPending,
  onVpnChangeQueued
}: AppDetailPanelProps) {
  const colors = useIconColors(app?.name || '')
  const { hasPermission, canAccessApp } = useAuth()
  const canViewVpn = hasPermission('vpn.view')
  const canManageVpn = hasPermission('vpn.manage')
  const canRestart = hasPermission('apps.restart')
  const canChangeGpu = hasPermission('apps.install')
  const canInstall = hasPermission('apps.install')
  const canDelete = hasPermission('apps.delete')
  const queryClient = useQueryClient()
  const [selectedProviderId, setSelectedProviderId] = useState<number | null>(null)
  const [killSwitchOverride, setKillSwitchOverride] = useState<boolean | null>(null)
  const [portForwarding, setPortForwarding] = useState(false)
  const [showVpnForm, setShowVpnForm] = useState(false)

  // VPN queries (only fetch if user has vpn.view permission)
  const { data: vpnProviders } = useQuery({
    queryKey: ['vpn-providers'],
    queryFn: vpnApi.listProviders,
    staleTime: 30000,
    enabled: canViewVpn,
  })

  const { data: appVpnConfig, isLoading: vpnConfigLoading } = useQuery({
    queryKey: ['app-vpn-config', app?.name],
    queryFn: () => appVpnApi.getConfig(app!.name),
    enabled: canViewVpn && !!app && isInstalled && !app.is_system,
    staleTime: 10000,
  })

  const { data: vpnPublicIp, isPending: vpnPublicIpPending, isError: vpnPublicIpError } = useQuery({
    queryKey: ['vpn-public-ip', app?.name, appVpnConfig?.vpn_provider_id],
    queryFn: () => appVpnApi.getPublicIp(app!.name),
    enabled: canViewVpn && !!app && isInstalled && !app.is_system && !!appVpnConfig,
    refetchInterval: 15000,
    staleTime: 5000,
  })

  // Query forwarded port when VPN is active with port forwarding enabled
  const { data: forwardedPortData, isPending: forwardedPortPending, isError: forwardedPortError } = useQuery({
    queryKey: ['vpn-forwarded-port', app?.name],
    queryFn: () => appVpnApi.getForwardedPort(app!.name),
    enabled: canViewVpn && !!app && !!appVpnConfig?.port_forwarding,
    refetchInterval: 10000,
    staleTime: 5000,
  })

  // Sync local state when config changes
  useEffect(() => {
    if (appVpnConfig) {
      setSelectedProviderId(appVpnConfig.vpn_provider_id)
      setKillSwitchOverride(appVpnConfig.kill_switch_override)
      setPortForwarding(appVpnConfig.port_forwarding)
    } else {
      setSelectedProviderId(null)
      setKillSwitchOverride(null)
      setPortForwarding(false)
    }
  }, [appVpnConfig])

  const assignVpnMutation = useMutation({
    mutationFn: ({ appName, providerId, killSwitch, portFwd }: { appName: string; providerId: number; killSwitch?: boolean; portFwd?: boolean }) =>
      appVpnApi.assignVpn(appName, { vpn_provider_id: providerId, kill_switch_override: killSwitch, port_forwarding: portFwd }),
    onSuccess: (_config, variables) => {
      queryClient.invalidateQueries({ queryKey: ['app-operations'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'states'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'installed'] })
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'pods', variables.appName] })
      queryClient.invalidateQueries({ queryKey: ['app-vpn-config', variables.appName] })
      onVpnChangeQueued()
    },
  })

  const removeVpnMutation = useMutation({
    mutationFn: (appName: string) => appVpnApi.removeVpn(appName),
    onSuccess: (_response, appName) => {
      queryClient.invalidateQueries({ queryKey: ['app-operations'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'states'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'installed'] })
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'pods', appName] })
      queryClient.invalidateQueries({ queryKey: ['app-vpn-config', appName] })
      setSelectedProviderId(null)
      setKillSwitchOverride(null)
      setPortForwarding(false)
      onVpnChangeQueued()
    },
  })

  const autoUpdateMutation = useMutation({
    mutationFn: ({ appName, enabled }: { appName: string; enabled: boolean }) => appsApi.setAutoUpdate(appName, enabled),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['apps', 'states'] })
    },
  })

  const isVpnChangePending = isOperationPending || assignVpnMutation.isPending || removeVpnMutation.isPending

  const enabledProviders = useMemo(() => vpnProviders?.filter((p: VpnProvider) => p.enabled) || [], [vpnProviders])

  if (!app) return null

  const primaryColor = colors[0]
  const categoryLabel = categoryInfo[app.category || 'other']?.label || app.category?.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
  const categoryIcon = categoryInfo[app.category || 'other']?.icon || defaultCategoryInfo.icon

  // Create background gradient
  const bgGradient = primaryColor
    ? `radial-gradient(ellipse at 0% 0%, ${toRgba(primaryColor, 0.15)} 0%, transparent 40%),
       radial-gradient(ellipse at 100% 100%, ${toRgba(primaryColor, 0.1)} 0%, transparent 40%)`
    : undefined

  return (
    <div
      className="w-[480px] flex-shrink-0 overflow-y-auto bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700 shadow-xl"
      role="region"
      aria-label={`${app.display_name} details`}
      style={{ background: bgGradient }}
    >
        {/* Status bar */}
        {(isInstalled || app.is_system) && (
          <div
            className={`h-1.5 w-full ${
              effectiveState === 'installing' || effectiveState === 'updating' || effectiveState === 'deleting' || effectiveState === 'restarting'
                ? 'bg-gradient-to-r from-blue-400 via-blue-500 to-blue-400 animate-pulse'
                : effectiveState === 'error'
                ? 'bg-red-500'
                : isHealthy
                ? 'bg-green-500'
                : 'bg-yellow-500'
            }`}
          />
        )}

        {/* Content */}
        <div className="p-6">
          {/* Header */}
          <div className="flex items-start gap-5">
            <div className="relative">
              <AppIcon appName={app.name} size={80} className="rounded-2xl shadow-xl" />
              {primaryColor && (
                <div
                  className="absolute inset-0 rounded-2xl -z-10 blur-2xl opacity-50"
                  style={{ background: primaryColor }}
                />
              )}
            </div>

            <div className="flex-1 min-w-0 pt-1">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 dark:text-white">{app.display_name}</h2>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="inline-flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                      {categoryIcon}
                      {categoryLabel}
                    </span>
                  </div>
                  {isInstalled && !app.is_system && (
                    <AskAssistantButton
                      label="Ask about this app"
                      context={{ kind: 'app', app: app.name }}
                      draft={`What's the state of ${app.display_name}? Anything I should look at?`}
                      className="mt-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline rounded"
                    />
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex flex-col gap-2 flex-shrink-0">
                  {app.is_browseable && canAccessApp(app.name) && (isInstalled || app.is_system) && !app.is_hidden && (
                    <button
                      onClick={onOpen}
                      className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold py-2 px-4 rounded-xl transition-colors flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      Open
                    </button>
                  )}
                  {canRestart && isInstalled && (
                    <button
                      type="button"
                      onClick={onRestart}
                      disabled={isOperationPending}
                      className="bg-gray-100 dark:bg-gray-800 hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50 text-gray-600 dark:text-gray-300 hover:text-white text-sm font-semibold py-2 px-4 rounded-xl transition-colors flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                      Restart
                    </button>
                  )}
                  {canInstall && isInstalled && effectiveState === 'installed' && updateAvailable && (
                    <button
                      onClick={onUpdate}
                      disabled={isOperationPending}
                      className="bg-emerald-600 hover:bg-emerald-500 disabled:cursor-not-allowed text-white text-sm font-semibold py-2 px-4 rounded-xl transition-colors flex items-center gap-1.5"
                    >
                      Update
                    </button>
                  )}
                  {canDelete && !app.is_system && isInstalled && effectiveState === 'installed' && (
                    <button
                      onClick={onDelete}
                      disabled={isOperationPending}
                      className="bg-gray-100 dark:bg-gray-800 hover:bg-red-600 disabled:cursor-not-allowed text-gray-600 dark:text-gray-300 hover:text-white text-sm font-semibold py-2 px-4 rounded-xl transition-colors flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Uninstall
                    </button>
                  )}
                  {app.is_system && !isInstalled && (effectiveState === 'idle' || effectiveState === 'error') && (
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      Installed by the Kubarr installer
                    </span>
                  )}
                   {canInstall && !app.is_system && !isInstalled && (effectiveState === 'idle' || effectiveState === 'error') && (
                    <button
                      onClick={onInstall}
                      className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold py-2 px-4 rounded-xl transition-colors flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      {effectiveState === 'error' ? 'Retry' : 'Install'}
                    </button>
                  )}
                  {(effectiveState === 'installing' || effectiveState === 'updating' || effectiveState === 'deleting' || effectiveState === 'restarting') && (
                    <button
                      disabled
                      className="bg-gray-100 dark:bg-gray-800 cursor-not-allowed text-gray-500 dark:text-gray-400 text-sm font-semibold py-2 px-4 rounded-xl flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                      {effectiveState === 'updating' ? 'Updating...' : effectiveState === 'installing' ? 'Installing...' : effectiveState === 'restarting' ? 'Restarting...' : 'Removing...'}
                    </button>
                  )}
                </div>
              </div>

              {/* Status */}
              <div className="flex items-center gap-2 mt-2">
                {app.is_system && (
                  <span className="inline-flex items-center gap-1.5 bg-purple-500/20 text-purple-600 dark:text-purple-400 text-sm px-3 py-1 rounded-full">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    System App
                  </span>
                )}
                {isInstalled && (
                  <span className={`inline-flex items-center gap-1.5 text-sm px-3 py-1 rounded-full ${
                    isHealthy
                      ? 'bg-green-500/20 text-green-600 dark:text-green-400'
                      : 'bg-yellow-500/20 text-yellow-600 dark:text-yellow-400'
                  }`}>
                    <span className={`w-2 h-2 rounded-full ${isHealthy ? 'bg-green-500' : 'bg-yellow-500'}`}></span>
                    {isHealthy ? 'Running' : 'Not Ready'}
                  </span>
                )}
                {!isInstalled && effectiveState === 'idle' && (
                  <span className="inline-flex items-center gap-1.5 bg-gray-500/20 text-gray-600 dark:text-gray-400 text-sm px-3 py-1 rounded-full">
                    Not Installed
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">About</h3>
            <p className="text-gray-600 dark:text-gray-400 leading-relaxed">{app.description}</p>
          </div>

          {isInstalled && !app.is_system && (
            <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
              <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Automatic updates</h3>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Update this app overnight; major updates always wait for you.</p>
                {autoUpdateMutation.isError && (
                  <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">Could not change automatic updates.</p>
                )}
              </div>
              {(() => {
                const checked = autoUpdateMutation.isPending ? autoUpdateMutation.variables.enabled : autoUpdate
                const switchDisabled = !canInstall || autoUpdateMutation.isPending
                return (
                  <button
                    type="button"
                    role="switch"
                    aria-label="Automatic updates"
                    aria-checked={checked}
                    disabled={switchDisabled}
                    onClick={() => autoUpdateMutation.mutate({ appName: app.name, enabled: !checked })}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${checked ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'} ${switchDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                )
              })()}
            </div>
          )}

          {updateAvailable && (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">Update available</h3>
                  <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">Review the version change before updating.</p>
                </div>
                {updateKind === 'major' ? (
                  <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white">Major update — review before updating</span>
                ) : (
                  <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">New</span>
                )}
              </div>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="rounded-lg bg-white p-3 dark:bg-gray-900/80">
                  <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">Current</span>
                  <p className="mt-1 font-mono text-sm font-semibold text-gray-900 dark:text-white">{currentVersion || 'Unknown'}</p>
                </div>
                <svg className="h-5 w-5 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
                <div className="rounded-lg bg-white p-3 dark:bg-gray-900/80">
                  <span className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">New</span>
                  <p className="mt-1 font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-300">{newVersion || 'Unknown'}</p>
                </div>
              </div>
            </div>
          )}

          {/* Details */}
          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4">
              <span className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">Category</span>
              <p className="text-sm font-medium text-gray-900 dark:text-white mt-1">{categoryLabel}</p>
            </div>
            <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4">
              <span className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">Type</span>
              <p className="text-sm font-medium text-gray-900 dark:text-white mt-1">
                {app.is_system ? 'System' : app.is_browseable ? 'Web App' : 'Background'}
              </p>
            </div>
          </div>

          <AppStorageInfo app={app} />

          <AppInternalEndpoints app={app} namespace={namespace} enabled={isInstalled || app.is_system} />

          {canChangeGpu && !app.is_system && isInstalled && (app.name === 'plex' || app.name === 'jellyfin') && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">GPU</h3>
              <div className="mt-3 rounded-lg bg-gray-50 p-4 dark:bg-gray-800/50">
                <GpuSelectionForm key={app.name} appName={app.name} disabled={isOperationPending}
                  onSubmit={gpu => { if (gpu) onChangeGpu(gpu) }} onDisable={() => onChangeGpu(null)} />
                {isOperationPending && <p role="status" className="mt-2 text-xs text-amber-600 dark:text-amber-400">GPU change pending while the app operation is queued or running</p>}
              </div>
            </div>
          )}

          {/* VPN Configuration */}
          {canViewVpn && !app.is_system && isInstalled && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                VPN
              </h3>

              {vpnConfigLoading ? (
                <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4 animate-pulse">
                  <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                </div>
              ) : enabledProviders.length === 0 ? (
                <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4 space-y-3">
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    No VPN providers configured.
                  </p>
                  {canManageVpn && (
                    <button
                      onClick={() => setShowVpnForm(true)}
                      className="w-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                      Add VPN Provider
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4 space-y-3">
                  {/* Provider selector */}
                  <div>
                    <label className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">Provider</label>
                    <div className="flex gap-2 mt-1">
                      <select
                        value={selectedProviderId ?? ''}
                        onChange={(e) => {
                          const val = e.target.value
                          setSelectedProviderId(val ? Number(val) : null)
                        }}
                        disabled={!canManageVpn || isVpnChangePending}
                        className="flex-1 min-w-0 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="">No VPN</option>
                        {enabledProviders.map((p: VpnProvider) => (
                          <option key={p.id} value={p.id}>{p.name} ({p.vpn_type === 'wireguard' ? 'WireGuard' : 'OpenVPN'})</option>
                        ))}
                      </select>
                      {canManageVpn && (
                        <button
                          onClick={() => setShowVpnForm(true)}
                          disabled={isVpnChangePending}
                          className="flex-shrink-0 p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-500 hover:text-blue-600 hover:border-blue-300 dark:hover:border-blue-600 transition-colors"
                          title="Add VPN provider"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Kill switch override */}
                  {canManageVpn && selectedProviderId && (
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">Kill Switch</label>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                          {killSwitchOverride === null ? 'Using provider default' : killSwitchOverride ? 'Forced on' : 'Forced off'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: 'Default', value: null },
                          { label: 'On', value: true },
                          { label: 'Off', value: false },
                        ].map((opt) => (
                          <button
                            key={String(opt.value)}
                            onClick={() => setKillSwitchOverride(opt.value as boolean | null)}
                            disabled={isVpnChangePending}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                              killSwitchOverride === opt.value
                                ? 'bg-blue-600 text-white'
                                : 'bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Port forwarding toggle */}
                  {canManageVpn && selectedProviderId && (
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">Port Forwarding</label>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                          {portForwarding ? 'NAT-PMP enabled' : 'Disabled'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: 'Off', value: false },
                          { label: 'On', value: true },
                        ].map((opt) => (
                          <button
                            key={String(opt.value)}
                            onClick={() => setPortForwarding(opt.value)}
                            disabled={isVpnChangePending}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                              portForwarding === opt.value
                                ? 'bg-blue-600 text-white'
                                : 'bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action buttons */}
                  {canManageVpn && (
                    <div className="flex gap-2 pt-1">
                      {selectedProviderId && (
                        <button
                          onClick={() => assignVpnMutation.mutate({
                            appName: app.name,
                            providerId: selectedProviderId,
                            killSwitch: killSwitchOverride ?? undefined,
                            portFwd: portForwarding,
                          })}
                          disabled={isVpnChangePending || (appVpnConfig?.vpn_provider_id === selectedProviderId && appVpnConfig?.kill_switch_override === killSwitchOverride && appVpnConfig?.port_forwarding === portForwarding)}
                          className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors"
                        >
                          {assignVpnMutation.isPending ? 'Saving...' : appVpnConfig ? 'Update VPN' : 'Enable VPN'}
                        </button>
                      )}
                      {appVpnConfig && (
                        <button
                          onClick={() => removeVpnMutation.mutate(app.name)}
                          disabled={isVpnChangePending}
                          className="bg-gray-200 dark:bg-gray-700 hover:bg-red-600 disabled:cursor-not-allowed text-gray-600 dark:text-gray-300 hover:text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors"
                        >
                          {removeVpnMutation.isPending ? 'Removing...' : 'Remove VPN'}
                        </button>
                      )}
                    </div>
                  )}

                  {isOperationPending && (
                    <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400" role="status">
                      <span className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-pulse"></span>
                      VPN change pending while the app operation is queued or running
                    </div>
                  )}

                  {/* Current configuration */}
                  {appVpnConfig && (
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400">
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                        VPN configured via {appVpnConfig.vpn_provider_name}
                        {appVpnConfig.effective_kill_switch && ' (kill switch on)'}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400">
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                        {vpnPublicIpError
                          ? 'VPN public IP: unable to retrieve (retrying...)'
                          : vpnPublicIpPending
                            ? 'VPN public IP: loading...'
                            : vpnPublicIp?.public_ip
                              ? `VPN public IP: ${vpnPublicIp.public_ip}`
                              : 'VPN public IP: unavailable (VPN may still be connecting)'}
                      </div>
                      {appVpnConfig.port_forwarding && (
                        <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400">
                          <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                          {forwardedPortError
                            ? 'Port forwarding: unable to retrieve port (retrying...)'
                            : forwardedPortPending
                              ? 'Port forwarding: loading...'
                              : forwardedPortData?.port
                                ? `Forwarded port: ${forwardedPortData.port}`
                                : 'Port forwarding: negotiating...'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        </div>

      {/* VPN Provider Form Modal */}
      {showVpnForm && (
        <VpnProviderForm
          onClose={() => setShowVpnForm(false)}
          onSave={() => {
            setShowVpnForm(false)
            queryClient.invalidateQueries({ queryKey: ['vpn-providers'] })
          }}
        />
      )}
    </div>
  )
}

function formatTimeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function operationErrorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'Unknown error'

  const apiError = error as { message?: unknown; response?: { data?: { detail?: unknown } } }
  const detail = apiError.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (typeof apiError.message === 'string') return apiError.message
  return 'Unknown error'
}

export default function AppsPage() {
  const { catalog, installedApps: installed, appStates, appStatuses: globalAppStatuses, refreshAppStatuses } = useMonitoring()
  const { hasPermission, canAccessApp } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const canSyncCatalog = hasPermission('apps.install')
  const { data: syncStatus } = useQuery({
    queryKey: ['catalog-sync-status'],
    queryFn: appsApi.getSyncStatus,
    refetchInterval: 60000,
  })
  const { data: operations = [], isLoading: operationsLoading } = useQuery({
    queryKey: ['app-operations'],
    queryFn: appsApi.getOperations,
    refetchInterval: query => query.state.data?.some(operation => operation.status === 'queued' || operation.status === 'running') ? 2000 : 15000,
  })
  const syncMutation = useMutation({
    mutationFn: appsApi.syncCatalog,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['catalog-sync-status'] })
      refreshAppStatuses()
      setToast({ message: 'Catalog updated from registry', type: 'success' })
    },
    onError: () => {
      setToast({ message: 'Catalog sync failed', type: 'error' })
    },
  })
  const [cardView, setCardView] = useState<CardView>(() => {
    try {
      return localStorage.getItem('kubarr.apps.cardView') === 'compact' ? 'compact' : 'cards'
    } catch {
      return 'cards'
    }
  })
  const changeCardView = (view: CardView) => {
    setCardView(view)
    try {
      localStorage.setItem('kubarr.apps.cardView', view)
    } catch {
      // Storage can be unavailable (private mode); the choice then lasts for this visit only.
    }
  }
  const [operationStatuses, setOperationStatuses] = useState<Record<string, OperationStatus>>({})
  const [selectedApp, setSelectedApp] = useState<AppConfig | null>(null)
  const [installDialogApp, setInstallDialogApp] = useState<string | null>(null)
  const [installError, setInstallError] = useState<string | null>(null)

  const filter = (searchParams.get('filter') as FilterType) || 'all'
  const categoryFilter = searchParams.get('category') || 'all'
  const activeTab: AppsTab = searchParams.get('tab') === 'operations' ? 'operations' : 'catalog'
  const activeOperationCount = operations.filter(operation => operation.status === 'queued' || operation.status === 'running' || operation.status === 'paused').length

  const setActiveTab = (tab: AppsTab) => {
    const next = new URLSearchParams(searchParams)
    if (tab === 'catalog') {
      next.delete('tab')
    } else {
      next.set('tab', tab)
    }
    setSearchParams(next)
  }

  const clearFilter = () => {
    setSearchParams({})
  }

  const setFilter = (nextFilter: FilterType) => {
    const next = new URLSearchParams(searchParams)
    if (nextFilter === 'all') {
      next.delete('filter')
    } else {
      next.set('filter', nextFilter)
    }
    setSearchParams(next)
  }

  const setCategoryFilter = (nextCategory: string) => {
    const next = new URLSearchParams(searchParams)
    if (nextCategory === 'all') {
      next.delete('category')
    } else {
      next.set('category', nextCategory)
    }
    setSearchParams(next)
  }

  const isLoading = catalog.length === 0

  // Filter apps based on filter type
  const filteredCatalog = useMemo(() => {
    if (!catalog) return []

    return catalog.filter(app => {
      if (categoryFilter !== 'all' && (app.category || 'other') !== categoryFilter) {
        return false
      }

      if (filter === 'all') return true

      const isInstalled = installed?.includes(app.name) || appStates[app.name]?.observed_state === 'installed' || appStates[app.name]?.observed_state === 'unhealthy'
      const appStatus = globalAppStatuses[app.name]
      const isHealthy = appStatus?.healthy === true

      switch (filter) {
        case 'installed':
          return isInstalled
        case 'healthy':
          return isInstalled && isHealthy
        case 'unhealthy':
          return isInstalled && !isHealthy
        case 'available':
          return !isInstalled
        case 'updates':
          return appStates[app.name]?.update_available === true
        default:
          return true
      }
    })
  }, [catalog, installed, appStates, globalAppStatuses, filter, categoryFilter])

  const categories = useMemo(() => {
    const available = new Set(catalog.map(app => app.category || 'other'))
    return Array.from(available).sort((a, b) => {
      const aIndex = categoryOrder.indexOf(a)
      const bIndex = categoryOrder.indexOf(b)
      if (aIndex === -1 && bIndex === -1) return a.localeCompare(b)
      if (aIndex === -1) return 1
      if (bIndex === -1) return -1
      return aIndex - bIndex
    })
  }, [catalog])

  const appDisplayNames = useMemo(
    () => Object.fromEntries(catalog.map(app => [app.name, app.display_name])),
    [catalog],
  )
  const activeOperationsByApp = useMemo(() => {
    const active: Record<string, AppOperation> = {}
    operations.forEach(operation => {
      if ((operation.status === 'queued' || operation.status === 'running' || operation.status === 'paused') && !active[operation.app_name]) {
        active[operation.app_name] = operation
      }
    })
    return active
  }, [operations])

  // Group apps by category
  const appsByCategory = useMemo(() => {
    if (!filteredCatalog) return {}

    const grouped: Record<string, AppConfig[]> = {}

    filteredCatalog.forEach(app => {
      const category = app.category || 'other'
      if (!grouped[category]) {
        grouped[category] = []
      }
      grouped[category].push(app)
    })

    return grouped
  }, [filteredCatalog])

  // Get sorted categories
  const sortedCategories = useMemo(() => {
    const categories = Object.keys(appsByCategory)
    return categories.sort((a, b) => {
      const aIndex = categoryOrder.indexOf(a)
      const bIndex = categoryOrder.indexOf(b)
      if (aIndex === -1 && bIndex === -1) return a.localeCompare(b)
      if (aIndex === -1) return 1
      if (bIndex === -1) return -1
      return aIndex - bIndex
    })
  }, [appsByCategory])

  // Keep the detail panel aligned with the current filters.
  useEffect(() => {
    const selectedAppIsVisible = selectedApp && filteredCatalog.some(app => app.name === selectedApp.name)
    if (!selectedAppIsVisible && sortedCategories.length > 0) {
      const firstCategory = sortedCategories[0]
      const firstApp = appsByCategory[firstCategory]?.[0]
      if (firstApp) setSelectedApp(firstApp)
    } else if (sortedCategories.length === 0 && selectedApp) {
      setSelectedApp(null)
    }
  }, [sortedCategories, appsByCategory, filteredCatalog, selectedApp])

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 5000)
  }

  type QueueAction = 'pause' | 'resume' | 'cancel' | 'retry'
  const canControlOperation = (operation: AppOperation) => {
    const permission = operation.operation === 'delete' ? 'apps.delete'
      : operation.operation === 'restart' ? 'apps.restart'
        : operation.operation === 'install' || operation.operation === 'update' ? 'apps.install' : null
    return permission !== null && hasPermission(permission)
  }
  const [pendingOperationId, setPendingOperationId] = useState<string | null>(null)
  const operationAction = useMutation({
    mutationFn: ({ action, operation }: { action: QueueAction; operation: AppOperation }) => {
      switch (action) {
        case 'pause': return appsApi.pauseOperation(operation.id)
        case 'resume': return appsApi.resumeOperation(operation.id)
        case 'cancel': return appsApi.cancelOperation(operation.id)
        case 'retry': return appsApi.retryOperation(operation.id)
      }
    },
    onSuccess: (result, { action, operation }) => {
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => {
        const entries = (current || []).map(item => item.id === operation.id
          ? action === 'retry' ? { ...item, status: 'retried' as const, message: 'A replacement operation was queued.' } : result
          : item)
        return action === 'retry' ? [result, ...entries.filter(item => item.id !== result.id)] : entries
      })
      showToast(`${operation.app_name}: ${action === 'retry' ? 'new operation queued' : action === 'cancel' && result.status === 'running' && result.stop_requested ? 'stop requested; awaiting worker outcome (not a rollback)' : `${action} successful`}`, 'success')
    },
    onError: (error: unknown, { action, operation }) => {
      showToast(`Could not ${action} ${operation.app_name}: ${operationErrorMessage(error)}. The queue will refresh; review the current state before trying again.`, 'error')
    },
    onSettled: (_result, _error, { operation }) => {
      setPendingOperationId(null)
      queryClient.invalidateQueries({ queryKey: ['app-operations'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'states'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'installed'] })
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'pods', operation.app_name] })
      refreshAppStatuses()
    },
  })

  const handleOperationAction = (action: QueueAction, operation: AppOperation) => {
    if (!canControlOperation(operation) || pendingOperationId || (action === 'cancel' && operation.stop_requested)) return
    if (action === 'cancel' && operation.status === 'running' && !window.confirm(`Request stop for running ${operation.operation} on ${operation.app_name}? This cannot roll back Helm or Kubernetes changes already made. The worker will attempt to stop and report an indeterminate external outcome; inspect the app afterward.`)) return
    if (action === 'retry' && !window.confirm(`Retry ${operation.operation} for ${operation.app_name}? The previous attempt failed and may have partially changed the app. Review the app's actual state first; retrying an install, update or removal could repeat destructive work.`)) return
    setPendingOperationId(operation.id)
    operationAction.mutate({ action, operation })
  }

  const setOperationState = (appName: string, state: OperationState | null, message?: string) => {
    if (state === null) {
      setOperationStatuses(prev => {
        const { [appName]: _, ...rest } = prev
        return rest
      })
    } else {
      setOperationStatuses(prev => ({
        ...prev,
        [appName]: { state, message }
      }))
    }
  }

  const installMutation = useMutation({
    mutationFn: (request: DeploymentRequest) => {
      setOperationState(request.app_name, 'installing')
      return appsApi.install(request)
    },
    onSuccess: (operation, request) => {
      const appName = request.app_name
      setInstallDialogApp(null)
      setInstallError(null)
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => [operation, ...(current || []).filter(item => item.id !== operation.id)])
      setOperationState(appName, null)
      queryClient.invalidateQueries({ queryKey: ['apps', 'states'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'installed'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'install-options', appName] })
      refreshAppStatuses()
      showToast(`${appName} install queued (${operation.id}). Track progress under Operations.`, 'success')
    },
    onError: (error: any, request) => {
      const appName = request.app_name
      setOperationState(appName, 'error', error.response?.data?.detail || error.message)
      setInstallError(operationErrorMessage(error))
      showToast(`Failed to install ${appName}: ${error.response?.data?.detail || error.message}`, 'error')
    },
  })

  const startInstall = (appName: string) => {
    if (!hasPermission('apps.install') || operationsLoading || activeOperationsByApp[appName] || installMutation.isPending) return
    setInstallError(null)
    setInstallDialogApp(appName)
  }

  const updateMutation = useMutation({
    mutationFn: (appName: string) => {
      setOperationState(appName, 'updating')
      return appsApi.update(appName)
    },
    onSuccess: (operation, appName) => {
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => [operation, ...(current || []).filter(item => item.id !== operation.id)])
      setOperationState(appName, null)
      refreshAppStatuses()
      showToast(`${appName} update queued`, 'success')
    },
    onError: (error: any, appName) => {
      setOperationState(appName, 'error', error.response?.data?.detail || error.message)
      showToast(`Failed to update ${appName}: ${error.response?.data?.detail || error.message}`, 'error')
    },
  })

  // Apps the Update all button would touch: installed user apps with a newer
  // chart and nothing already in flight. System apps update with Kubarr.
  const updatableApps = useMemo(
    () => catalog
      .filter(app => !app.is_system && appStates[app.name]?.update_available === true && !activeOperationsByApp[app.name])
      .map(app => app.name),
    [catalog, appStates, activeOperationsByApp],
  )

  const updateAllMutation = useMutation({
    mutationFn: appsApi.updateAll,
    onSuccess: result => {
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => [
        ...result.queued,
        ...(current || []).filter(item => !result.queued.some(queued => queued.id === item.id)),
      ])
      refreshAppStatuses()
      const queued = result.queued.length
      const skipped = result.skipped.length
      if (queued === 0 && skipped === 0) {
        showToast('Everything is already up to date', 'success')
      } else if (skipped === 0) {
        showToast(`${queued} update${queued === 1 ? '' : 's'} queued`, 'success')
      } else {
        showToast(
          `${queued} queued, ${skipped} skipped: ${result.skipped.map(s => `${s.app_name} (${s.reason})`).join(', ')}`,
          queued === 0 ? 'error' : 'success',
        )
      }
    },
    onError: (error: { response?: { data?: { detail?: string } }; message: string }) => {
      showToast(`Failed to queue updates: ${error.response?.data?.detail || error.message}`, 'error')
    },
  })

  const updateAll = () => {
    const names = updatableApps.join(', ')
    if (window.confirm(`Update ${updatableApps.length} app${updatableApps.length === 1 ? '' : 's'}?\n\n${names}\n\nThey update one after another, and each restarts while it updates.`)) {
      updateAllMutation.mutate()
    }
  }

  const gpuUpdateMutation = useMutation({
    mutationFn: ({ appName, gpu }: { appName: string; gpu: GpuSelection | null }) => {
      setOperationState(appName, 'updating')
      return appsApi.update(appName, gpu)
    },
    onSuccess: (operation, { appName }) => {
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => [operation, ...(current || []).filter(item => item.id !== operation.id)])
      setOperationState(appName, null)
      refreshAppStatuses()
      showToast(`${appName} GPU change queued`, 'success')
    },
    onError: (error: unknown, { appName }) => {
      const message = operationErrorMessage(error)
      setOperationState(appName, 'error', message)
      showToast(`Failed to change ${appName} GPU settings: ${message}`, 'error')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (appName: string) => {
      setOperationState(appName, 'deleting')
      return appsApi.delete(appName)
    },
    onSuccess: (operation, appName) => {
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => [operation, ...(current || []).filter(item => item.id !== operation.id)])
      setOperationState(appName, null)
      refreshAppStatuses()
      showToast(`${appName} uninstall queued`, 'success')
    },
    onError: (error: any, appName) => {
      setOperationState(appName, 'error', error.response?.data?.detail || error.message)
      showToast(`Failed to uninstall ${appName}: ${error.response?.data?.detail || error.message}`, 'error')
    },
  })

  const restartMutation = useMutation({
    mutationFn: (appName: string) => {
      setOperationState(appName, 'restarting')
      return appsApi.restart(appName)
    },
    onSuccess: (operation, appName) => {
      queryClient.setQueryData<AppOperation[]>(['app-operations'], current => [operation, ...(current || []).filter(item => item.id !== operation.id)])
      queryClient.invalidateQueries({ queryKey: ['app-operations'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'states'] })
      queryClient.invalidateQueries({ queryKey: ['apps', 'installed'] })
      queryClient.invalidateQueries({ queryKey: ['monitoring', 'pods', appName] })
      setOperationState(appName, null)
      refreshAppStatuses()
      showToast(`${appName} restart queued`, 'success')
    },
    onError: (error: unknown, appName) => {
      const message = operationErrorMessage(error)
      setOperationState(appName, 'error', message)
      showToast(`Failed to restart ${appName}: ${message}`, 'error')
    },
  })

  const getAppState = (app: AppConfig) => {
    const isInstalled = installed?.includes(app.name)
    const operationStatus = operationStatuses[app.name]
    const activeOperation = activeOperationsByApp[app.name]
    const appState = appStates[app.name]
    const globalStatus = globalAppStatuses[app.name]
    const isHealthy = appState?.healthy === true || globalStatus?.healthy === true

    let effectiveState: string
    if (operationStatus) {
      effectiveState = operationStatus.state
    } else if (activeOperation) {
      effectiveState = activeOperation.operation === 'delete'
        ? 'deleting'
        : activeOperation.operation === 'update'
          ? 'updating'
          : activeOperation.operation === 'restart'
            ? 'restarting'
            : 'installing'
    } else if (appState?.observed_state === 'installing') {
      effectiveState = 'installing'
    } else if (appState?.observed_state === 'deleting') {
      effectiveState = 'deleting'
    } else if (appState?.observed_state === 'failed') {
      effectiveState = 'error'
    } else if (appState?.observed_state === 'installed' || appState?.observed_state === 'unhealthy') {
      effectiveState = 'installed'
    } else if (appState?.observed_state === 'not_installed') {
      effectiveState = 'idle'
    } else if (isInstalled) {
      effectiveState = globalStatus?.loading ? 'loading' : 'installed'
    } else {
      effectiveState = 'idle'
    }

    const serverInstalled = appState?.observed_state === 'installed' || appState?.observed_state === 'unhealthy' || appState?.observed_state === 'installing'
    return { isInstalled: isInstalled || serverInstalled, isHealthy, effectiveState }
  }

  const handleOpen = (app: AppConfig) => {
    appsApi.logAccess(app.name).catch(() => {})
    window.open(`/auth/host-transfer/start?app=${encodeURIComponent(app.name)}`, '_blank', 'noopener,noreferrer')
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
      </div>
    )
  }

  return (
    <div className="flex h-[calc(100dvh-4rem-2.5rem-1px)] -my-8 -mx-4 sm:-mx-6 lg:-mx-8 xl:-mx-12 2xl:-mx-16">
      {installDialogApp && <InstallWizard appName={installDialogApp} onClose={() => setInstallDialogApp(null)}
        pending={installMutation.isPending} error={installError} onSubmit={request => installMutation.mutate(request)} />}
      {/* Toast Notification */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-6 py-4 rounded-xl shadow-lg border backdrop-blur-sm ${
          toast.type === 'success'
            ? 'bg-green-100/90 dark:bg-green-900/90 border-green-300 dark:border-green-700 text-green-800 dark:text-green-100'
            : 'bg-red-100/90 dark:bg-red-900/90 border-red-300 dark:border-red-700 text-red-800 dark:text-red-100'
        }`}>
          <div className="flex items-center gap-3">
            <div className="flex-shrink-0">
              {toast.type === 'success' ? (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              )}
            </div>
            <div className="flex-1">{toast.message}</div>
            <button
              onClick={() => setToast(null)}
              className="flex-shrink-0 hover:opacity-75"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Left: Header + Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <div className="flex-shrink-0 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-gray-200 dark:border-gray-800 px-4 sm:px-6 lg:px-8 xl:px-12 2xl:px-16 py-4">
          <div>
            <h1 className="text-3xl font-bold">Apps</h1>
            <p className="text-gray-500 dark:text-gray-400 mt-2">
              {activeTab === 'catalog' ? 'Browse and install applications for your media server' : 'Track application work handled by the cluster worker'}
            </p>
          </div>
          {activeTab === 'catalog' && <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Card size" className="flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm dark:border-gray-700 dark:bg-gray-800">
              {([
                { view: 'cards', label: 'Cards', path: 'M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z' },
                { view: 'compact', label: 'Compact', path: 'M4 6h16M4 10h16M4 14h16M4 18h16' },
              ] as const).map(option => (
                <button
                  key={option.view}
                  type="button"
                  onClick={() => changeCardView(option.view)}
                  aria-pressed={cardView === option.view}
                  title={`${option.label} view`}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    cardView === option.view
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
                  }`}
                >
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={option.path} />
                  </svg>
                  {option.label}
                </button>
              ))}
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as FilterType)}
              aria-label="App status"
              className="px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer shadow-sm"
            >
              <option value="all">All Apps</option>
              <option value="installed">Installed</option>
              <option value="healthy">Healthy</option>
              <option value="unhealthy">Unhealthy</option>
              <option value="available">Available</option>
              <option value="updates">Updates Ready</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="App category"
              className="px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer shadow-sm"
            >
              <option value="all">All Categories</option>
              {categories.map(category => (
                <option key={category} value={category}>
                  {categoryInfo[category]?.label || category.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())}
                </option>
              ))}
            </select>
            <span className="text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap" title={syncStatus?.last_synced ?? undefined}>
              {syncStatus?.last_synced ? `Catalog updated ${formatTimeAgo(syncStatus.last_synced)}` : 'Catalog not synced yet'}
            </span>
            {canSyncCatalog && (
              <button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                title="Fetch the latest catalog from GitHub"
                className="px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-wait shadow-sm flex items-center gap-2"
              >
                <svg className={`w-4 h-4 ${syncMutation.isPending ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {syncMutation.isPending ? 'Syncing…' : 'Refresh Catalog'}
              </button>
            )}
            {canSyncCatalog && updatableApps.length > 0 && (
              <button
                onClick={updateAll}
                disabled={updateAllMutation.isPending}
                title={`Update ${updatableApps.join(', ')}`}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 disabled:cursor-wait shadow-sm flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                {updateAllMutation.isPending ? 'Queuing…' : `Update all (${updatableApps.length})`}
              </button>
            )}
          </div>}
        </div>

        <div className="flex-shrink-0 border-b border-gray-200 px-4 dark:border-gray-800 sm:px-6 lg:px-8 xl:px-12 2xl:px-16">
          <nav aria-label="Apps views" className="flex gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              aria-current={activeTab === 'catalog' ? 'page' : undefined}
              className={`border-b-2 px-1 py-3 text-sm font-semibold transition-colors ${activeTab === 'catalog' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('operations')}
              aria-current={activeTab === 'operations' ? 'page' : undefined}
              className={`flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition-colors ${activeTab === 'operations' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}
            >
              Operations
              {activeOperationCount > 0 && <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">{activeOperationCount}</span>}
            </button>
          </nav>
        </div>

        {/* Main content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 xl:px-12 2xl:px-16 py-8 space-y-8">
          {activeTab === 'operations' ? (
            <OperationQueue operations={operations} displayNames={appDisplayNames} canManage={canControlOperation} pendingId={pendingOperationId} onAction={handleOperationAction} />
          ) : <>

          {/* Empty State */}
          {sortedCategories.length === 0 && (filter !== 'all' || categoryFilter !== 'all') && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="p-4 bg-gray-100 dark:bg-gray-800 rounded-full mb-4">
                <svg className="w-12 h-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                No matching apps found
              </h3>
              <p className="text-gray-500 dark:text-gray-400 mb-4">
                {filter === 'installed' && "You haven't installed any apps yet."}
                {filter === 'healthy' && "No apps are currently healthy."}
                {filter === 'unhealthy' && "All your installed apps are healthy!"}
                {filter === 'available' && "You've installed all available apps!"}
                {filter === 'updates' && "No apps have updates ready."}
                {filter === 'all' && categoryFilter !== 'all' && 'No apps are available in this category.'}
              </p>
              <button
                onClick={clearFilter}
                className="px-4 py-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-200 transition-colors"
              >
                View all apps
              </button>
            </div>
          )}

          {/* Category Sections */}
          {sortedCategories.map(category => {
            const info = categoryInfo[category] || { ...defaultCategoryInfo, label: category.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) }
            const apps = appsByCategory[category]

            return (
              <section key={category} className="space-y-4">
                {/* Category Header */}
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-gradient-to-br from-gray-100 to-gray-50 dark:from-gray-800 dark:to-gray-800/50 rounded-xl text-blue-600 dark:text-blue-400 shadow-sm">
                    {info.icon}
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold">{info.label}</h2>
                    <p className="text-sm text-gray-500">{info.description}</p>
                  </div>
                  <div className="ml-auto">
                    <span className="text-sm text-gray-500 bg-gray-100 dark:bg-gray-800 px-3 py-1 rounded-full">
                      {apps.length} app{apps.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>

                {/* Apps Grid */}
                <div className={cardView === 'compact'
                  ? 'grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
                  : 'grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'}>
                  {apps.map(app => {
                    const { isInstalled, isHealthy, effectiveState } = getAppState(app)
                    const updateAvailable = appStates[app.name]?.update_available === true
                    return (
                      <AppCardComponent
                        key={app.name}
                        app={app}
                        isInstalled={isInstalled}
                        isHealthy={isHealthy}
                        effectiveState={effectiveState}
                        isSelected={selectedApp?.name === app.name}
                         onInstall={() => startInstall(app.name)}
                        onUpdate={() => updateMutation.mutate(app.name)}
                        onDelete={() => deleteMutation.mutate(app.name)}
                        onOpen={() => handleOpen(app)}
                        onClick={() => setSelectedApp(app)}
                        updateAvailable={updateAvailable}
                        isOperationPending={operationsLoading || Boolean(activeOperationsByApp[app.name]) ||
                           (installMutation.isPending && installMutation.variables?.app_name === app.name) ||
                          (updateMutation.isPending && updateMutation.variables === app.name) ||
                          (gpuUpdateMutation.isPending && gpuUpdateMutation.variables?.appName === app.name) ||
                          (deleteMutation.isPending && deleteMutation.variables === app.name) ||
                           (restartMutation.isPending && restartMutation.variables === app.name)}
                        canInstall={hasPermission('apps.install')}
                        canDelete={hasPermission('apps.delete')}
                        canOpen={canAccessApp(app.name)}
                        compact={cardView === 'compact'}
                      />
                    )
                  })}
                </div>
              </section>
            )
          })}
          </>}
        </div>
      </div>

      {/* App Detail Panel (right sidebar) */}
      {activeTab === 'catalog' && selectedApp && (() => {
        const { isInstalled, isHealthy, effectiveState } = getAppState(selectedApp)
        const namespace = appStates[selectedApp.name]?.namespace || selectedApp.name
        const selectedAppState = appStates[selectedApp.name]
        const updateAvailable = selectedAppState?.update_available === true
        return (
          <AppDetailPanel
            app={selectedApp}
            namespace={namespace}
            isInstalled={isInstalled}
            isHealthy={isHealthy}
            effectiveState={effectiveState}
             onInstall={() => startInstall(selectedApp.name)}
            onUpdate={() => updateMutation.mutate(selectedApp.name)}
            onChangeGpu={gpu => { if (canSyncCatalog && !gpuUpdateMutation.isPending && !operationsLoading && !activeOperationsByApp[selectedApp.name]) gpuUpdateMutation.mutate({ appName: selectedApp.name, gpu }) }}
            onDelete={() => deleteMutation.mutate(selectedApp.name)}
            onRestart={() => restartMutation.mutate(selectedApp.name)}
            onOpen={() => handleOpen(selectedApp)}
            updateAvailable={updateAvailable}
            currentVersion={selectedAppState?.installed_chart_version}
            newVersion={selectedAppState?.available_chart_version}
            autoUpdate={selectedAppState?.auto_update}
            updateKind={selectedAppState?.available_update_kind}
            isOperationPending={operationsLoading || Boolean(activeOperationsByApp[selectedApp.name]) ||
               (installMutation.isPending && installMutation.variables?.app_name === selectedApp.name) ||
              (updateMutation.isPending && updateMutation.variables === selectedApp.name) ||
              (gpuUpdateMutation.isPending && gpuUpdateMutation.variables?.appName === selectedApp.name) ||
              (deleteMutation.isPending && deleteMutation.variables === selectedApp.name) ||
              (restartMutation.isPending && restartMutation.variables === selectedApp.name)}
            onVpnChangeQueued={() => showToast('VPN change queued', 'success')}
          />
        )
      })()}
    </div>
  )
}
