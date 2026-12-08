import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppConfig, AppOperation, AppState } from '../types'
import AppsPage from './AppsPage'

const mocks = vi.hoisted(() => ({
  restart: vi.fn(),
  install: vi.fn(),
  getInstallOptions: vi.fn(),
  update: vi.fn(),
  updateAll: vi.fn(),
  getGpus: vi.fn(),
  pauseOperation: vi.fn(),
  resumeOperation: vi.fn(),
  cancelOperation: vi.fn(),
  retryOperation: vi.fn(),
  getOperations: vi.fn(),
  listProviders: vi.fn(),
  getVpnConfig: vi.fn(),
  getPublicIp: vi.fn(),
  getForwardedPort: vi.fn(),
  assignVpn: vi.fn(),
  removeVpn: vi.fn(),
  refreshAppStatuses: vi.fn(),
  setAutoUpdate: vi.fn(),
  sonarrState: {} as Partial<AppState>,
  canRestart: true,
  canInstall: true,
  canDelete: false,
  showPlex: false,
  showDevelopment: false,
  showSystemExporter: false,
  plexInstalled: false,
  canViewVpn: false,
  canManageVpn: false,
}))

vi.mock('../api/apps', () => ({
  appsApi: {
    getSyncStatus: vi.fn().mockResolvedValue({ last_synced: null }),
    getOperations: (...args: unknown[]) => mocks.getOperations(...args),
    restart: (...args: unknown[]) => mocks.restart(...args),
    pauseOperation: (...args: unknown[]) => mocks.pauseOperation(...args),
    resumeOperation: (...args: unknown[]) => mocks.resumeOperation(...args),
    cancelOperation: (...args: unknown[]) => mocks.cancelOperation(...args),
    retryOperation: (...args: unknown[]) => mocks.retryOperation(...args),
    syncCatalog: vi.fn(),
    install: (...args: unknown[]) => mocks.install(...args),
    getInstallOptions: (...args: unknown[]) => mocks.getInstallOptions(...args),
    update: (...args: unknown[]) => mocks.update(...args),
    updateAll: (...args: unknown[]) => mocks.updateAll(...args),
    getGpus: (...args: unknown[]) => mocks.getGpus(...args),
    setAutoUpdate: (...args: unknown[]) => mocks.setAutoUpdate(...args),
    delete: vi.fn(),
    logAccess: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('../api/monitoring', () => ({
  monitoringApi: { getEndpoints: vi.fn().mockResolvedValue([]) },
}))

vi.mock('../api/vpn', () => ({
  vpnApi: { listProviders: (...args: unknown[]) => mocks.listProviders(...args) },
  appVpnApi: {
    getConfig: (...args: unknown[]) => mocks.getVpnConfig(...args),
    getPublicIp: (...args: unknown[]) => mocks.getPublicIp(...args),
    getForwardedPort: (...args: unknown[]) => mocks.getForwardedPort(...args),
    assignVpn: (...args: unknown[]) => mocks.assignVpn(...args),
    removeVpn: (...args: unknown[]) => mocks.removeVpn(...args),
  },
}))

vi.mock('../components/AppIcon', () => ({
  AppIcon: ({ appName }: { appName: string }) => <span>{appName} icon</span>,
  useIconColors: () => [],
}))

vi.mock('../components/vpn/VpnProviderForm', () => ({
  VpnProviderForm: () => null,
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    canAccessApp: () => true,
    hasPermission: (permission: string) => {
      if (permission === 'apps.restart') return mocks.canRestart
      if (permission === 'apps.install') return mocks.canInstall
      if (permission === 'apps.delete') return mocks.canDelete
      if (permission === 'vpn.view') return mocks.canViewVpn
      if (permission === 'vpn.manage') return mocks.canManageVpn
      return false
    },
  }),
}))

const app: AppConfig = {
  name: 'sonarr',
  display_name: 'Sonarr',
  description: 'TV manager',
  icon: null,
  version: '1.0.0',
  container_image: 'sonarr:latest',
  default_port: 8989,
  resource_requirements: {
    cpu_request: '100m',
    cpu_limit: '1',
    memory_request: '128Mi',
    memory_limit: '512Mi',
  },
  environment_variables: {},
  volumes: [],
  category: 'media-manager',
  is_system: false,
  is_hidden: false,
  is_browseable: true,
}

const appState: AppState = {
  app_name: 'sonarr',
  namespace: 'sonarr',
  desired_state: 'installed',
  observed_state: 'installed',
  healthy: true,
  message: null,
  installed_chart_version: '1.0.0',
  available_chart_version: '1.0.0',
  update_available: false,
  auto_update: true,
  available_update_kind: null,
  last_operation_id: null,
  last_checked_at: null,
  updated_at: new Date().toISOString(),
}

const queuedRestart: AppOperation = {
  id: 'restart-1',
  app_name: 'sonarr',
  operation: 'restart',
  status: 'queued',
  stop_requested: false,
  message: null,
  error: null,
  attempts: 0,
  created_by: 1,
  created_at: new Date().toISOString(),
  started_at: null,
  finished_at: null,
  updated_at: new Date().toISOString(),
}

vi.mock('../contexts/MonitoringContext', () => ({
  useMonitoring: () => ({
    catalog: [app, ...(mocks.showPlex ? [{ ...app, name: 'plex', display_name: 'Plex' }] : []),
      ...(mocks.showDevelopment ? [{ ...app, name: 'redmine', display_name: 'Redmine', category: 'development' }] : []),
      ...(mocks.showSystemExporter ? [{ ...app, name: 'node-exporter', display_name: 'Node Exporter', category: 'monitoring', is_system: true, is_browseable: false }] : [])],
    installedApps: mocks.plexInstalled ? ['sonarr', 'plex'] : ['sonarr'],
    appStates: mocks.plexInstalled ? { sonarr: { ...appState, ...mocks.sonarrState }, plex: { ...appState, app_name: 'plex' } } : { sonarr: { ...appState, ...mocks.sonarrState } },
    appStatuses: { sonarr: { healthy: true, loading: false, pods: [] } },
    refreshAppStatuses: mocks.refreshAppStatuses,
  }),
}))

function renderPage() {
  if (!mocks.getInstallOptions.getMockImplementation()) {
    mocks.getInstallOptions.mockImplementation(async (name: string) => ({ app_name: name, chart_version: '1.0.0', mounts: [], workloads: {}, config: null, required: { main: [] }, reserved: { main: ['/config'] }, vpn_supported: false, gpu_supported: name === 'plex' }))
  }
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AppsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  return { ...view, queryClient }
}

describe('AppsPage development category', () => {
  it('groups development apps under Development and exposes the category filter', async () => {
    mocks.showDevelopment = true
    mocks.getOperations.mockResolvedValue([])
    try {
      renderPage()
      expect(await screen.findByRole('heading', { name: 'Development' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'Development' })).toHaveValue('development')
      expect(screen.getByText('Redmine')).toBeInTheDocument()
    } finally {
      mocks.showDevelopment = false
    }
  })
})

describe('AppsPage system apps', () => {
  beforeEach(() => {
    mocks.getOperations.mockResolvedValue([])
  })

  it('never offers an install the API refuses for a system app', async () => {
    // install-options rejects every kubarr.io/system chart, so the wizard this
    // button opens can only ever report that it could not load them. The
    // installer owns these releases; the card has to say so instead.
    mocks.showSystemExporter = true
    try {
      renderPage()
      const card = (await screen.findByText('Node Exporter')).closest('div.group') as HTMLElement
      expect(card).not.toBeNull()
      expect(within(card).queryByRole('button', { name: 'Install' })).not.toBeInTheDocument()
      expect(within(card).queryByRole('button', { name: 'Retry Install' })).not.toBeInTheDocument()
      const note = within(card).getByRole('button', { name: 'Installed by the Kubarr installer' })
      expect(note).toBeDisabled()
    } finally {
      mocks.showSystemExporter = false
    }
  })
})

describe('AppsPage restart action', () => {
  beforeEach(() => {
    mocks.canRestart = true
    mocks.canViewVpn = false
    mocks.canManageVpn = false
    mocks.getOperations.mockResolvedValue([])
    mocks.restart.mockReset()
    mocks.listProviders.mockReset()
    mocks.getVpnConfig.mockReset()
    mocks.getPublicIp.mockReset()
    mocks.getForwardedPort.mockReset()
    mocks.assignVpn.mockReset()
    mocks.removeVpn.mockReset()
    mocks.refreshAppStatuses.mockReset()
  })

  it('restarts the selected installed app and disables the action while the request is pending', async () => {
    mocks.restart.mockReturnValue(new Promise<AppOperation>(() => {}))
    renderPage()

    const restart = await screen.findByRole('button', { name: 'Restart', exact: true })
    await waitFor(() => expect(restart).toBeEnabled())

    fireEvent.click(restart)

    await waitFor(() => expect(mocks.restart).toHaveBeenCalledWith('sonarr'))
    await waitFor(() => expect(restart).toBeDisabled())
  })

  it('does not expose restart without the apps.restart permission', async () => {
    mocks.canRestart = false
    renderPage()

    await screen.findByRole('heading', { name: 'Sonarr', level: 2 })
    expect(screen.queryByRole('button', { name: 'Restart', exact: true })).not.toBeInTheDocument()
  })

  it('disables restart while the app already has a queued operation', async () => {
    mocks.getOperations.mockResolvedValue([queuedRestart])
    renderPage()

    const restart = await screen.findByRole('button', { name: 'Restart', exact: true })
    await waitFor(() => expect(restart).toBeDisabled())

    fireEvent.click(restart)
    expect(mocks.restart).not.toHaveBeenCalled()
  })
})

describe('AppsPage operation controls', () => {
  beforeEach(() => {
    mocks.canInstall = true
    mocks.canRestart = true
    mocks.canDelete = false
    mocks.canViewVpn = false
    mocks.getOperations.mockReset()
    mocks.pauseOperation.mockReset()
    mocks.resumeOperation.mockReset()
    mocks.cancelOperation.mockReset()
    mocks.retryOperation.mockReset()
    mocks.refreshAppStatuses.mockReset()
  })

  it('pauses a queued operation and invalidates operation and app state', async () => {
    mocks.getOperations.mockResolvedValue([queuedRestart])
    mocks.pauseOperation.mockResolvedValue({ ...queuedRestart, status: 'paused' })
    const { queryClient } = renderPage()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pause Sonarr restart' }))
    await waitFor(() => expect(mocks.pauseOperation).toHaveBeenCalledWith('restart-1'))
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['app-operations'] }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['apps', 'states'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['apps', 'installed'] })
  })

  it('permits restart controls without install permission, but not delete controls', async () => {
    mocks.canInstall = false
    mocks.getOperations.mockResolvedValue([queuedRestart, { ...queuedRestart, id: 'delete-1', operation: 'delete' }])
    mocks.pauseOperation.mockResolvedValue({ ...queuedRestart, status: 'paused' })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    const restartPause = await screen.findByRole('button', { name: 'Pause Sonarr restart' })
    expect(restartPause).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Pause Sonarr delete' })).toBeDisabled()
    fireEvent.click(restartPause)
    await waitFor(() => expect(mocks.pauseOperation).toHaveBeenCalledWith('restart-1'))
  })

  it('confirms a running stop request and displays the accepted request without claiming cancellation', async () => {
    const running = { ...queuedRestart, status: 'running' }
    const requested = { ...running, stop_requested: true, message: 'Stop requested' }
    mocks.getOperations.mockResolvedValueOnce([running]).mockResolvedValue([requested])
    let resolve!: (value: AppOperation) => void
    mocks.cancelOperation.mockReturnValue(new Promise<AppOperation>(done => { resolve = done }))
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirm)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    const stop = await screen.findByRole('button', { name: 'Request stop Sonarr restart' })
    fireEvent.click(stop)
    expect(mocks.cancelOperation).not.toHaveBeenCalled()
    fireEvent.click(stop)
    await waitFor(() => expect(mocks.cancelOperation).toHaveBeenCalledWith('restart-1'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('cannot roll back'))
    expect(screen.getByText('Requesting stop…')).toBeInTheDocument()
    expect(stop).toBeDisabled()
    resolve(requested)
    expect(await screen.findByRole('button', { name: 'Stop requested Sonarr restart' })).toBeDisabled()
    expect(screen.getByText('Stop requested; awaiting worker outcome')).toBeInTheDocument()
    expect(screen.queryByText('Cancelled')).not.toBeInTheDocument()
    expect(mocks.cancelOperation).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Pause Sonarr restart/ })).not.toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('requires the original operation permission to request a running stop', async () => {
    mocks.canRestart = false
    mocks.getOperations.mockResolvedValue([{ ...queuedRestart, status: 'running' }])
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    expect(await screen.findByRole('button', { name: 'Request stop Sonarr restart' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Request stop Sonarr restart' })).toHaveAttribute('title', 'Requires apps.restart permission')
  })

  it('requires confirmation before retrying a failed action and blocks it without permission', async () => {
    mocks.getOperations.mockResolvedValue([{ ...queuedRestart, status: 'failed', operation: 'delete' }])
    mocks.retryOperation.mockResolvedValue({ ...queuedRestart, id: 'new-retry' })
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirm)
    const { unmount } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    const retry = await screen.findByRole('button', { name: 'Retry Sonarr delete' })
    expect(retry).toBeDisabled()
    mocks.canDelete = true
    unmount()
    const { unmount: unmountAllowed } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    const allowedRetry = await screen.findByRole('button', { name: 'Retry Sonarr delete' })
    fireEvent.click(allowedRetry)
    expect(mocks.retryOperation).not.toHaveBeenCalled()
    fireEvent.click(allowedRetry)
    await waitFor(() => expect(mocks.retryOperation).toHaveBeenCalledWith('restart-1'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('partially changed'))
    unmountAllowed()
    mocks.canDelete = false
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Operations' }))
    expect(await screen.findByRole('button', { name: 'Retry Sonarr delete' })).toBeDisabled()
    vi.unstubAllGlobals()
  })
})

describe('AppsPage GPU requests', () => {
  beforeEach(() => {
    mocks.showPlex = true
    mocks.plexInstalled = false
    mocks.canInstall = true
    mocks.getOperations.mockResolvedValue([])
    mocks.getGpus.mockResolvedValue([{ name: 'gpu-node', ready: true, schedulable: true, allocatable: { 'gpu.intel.com/i915': 1 } }])
    mocks.getInstallOptions.mockImplementation(async (name: string) => ({ app_name: name, chart_version: '1.0.0', mounts: [{ name: 'library', source: 'media', target: '/data', mode: 'read' }], workloads: {}, config: { create: true, existing_claim: '', storage_class_name: '', size: '5Gi' }, required: { main: [] }, reserved: { main: ['/config'] }, vpn_supported: false, gpu_supported: name === 'plex' }))
    mocks.install.mockReset()
    mocks.update.mockReset()
    mocks.getGpus.mockReset()
    mocks.getGpus.mockResolvedValue([{ name: 'gpu-node', ready: true, schedulable: true, allocatable: { 'gpu.intel.com/i915': 1 } }])
  })

  it('sends the selected GPU in a Plex install request', async () => {
    mocks.install.mockResolvedValue({ ...queuedRestart, app_name: 'plex', operation: 'install' })
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Install', exact: true })[0])
    expect(mocks.install).not.toHaveBeenCalled()
    await screen.findByRole('dialog', { name: 'Install plex' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Enable hardware acceleration/ }))
    const select = await screen.findByRole('combobox', { name: 'GPU node and resource' })
    await waitFor(() => expect(select).toBeEnabled())
    fireEvent.change(select, { target: { value: JSON.stringify({ vendor: 'intel', node_name: 'gpu-node', resource_name: 'gpu.intel.com/i915' }) } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(mocks.install).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm install' }))
    await waitFor(() => expect(mocks.install).toHaveBeenCalledWith({ app_name: 'plex', chart_version: '1.0.0', storage: { mounts: [{ name: 'library', source: 'media', target: '/data', mode: 'read' }], config: { create: true, existing_claim: '', storage_class_name: '', size: '5Gi' } }, vpn: null, gpu: { vendor: 'intel', node_name: 'gpu-node', resource_name: 'gpu.intel.com/i915' } }))
  })

  it('opens the same wizard from the Plex detail panel without queuing', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    const panel = screen.getByRole('region', { name: 'Plex details' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Install', exact: true }))
    expect(await screen.findByRole('dialog', { name: 'Install plex' })).toBeInTheDocument()
    expect(mocks.install).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mocks.install).not.toHaveBeenCalled()
  })

  it('removes card and header GPU buttons, and applies and disables GPU inline in the sidebar', async () => {
    mocks.plexInstalled = true
    mocks.update.mockResolvedValue({ ...queuedRestart, app_name: 'plex', operation: 'update' })
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    const sidebar = screen.getByRole('region', { name: 'Plex details' })
    expect(screen.queryByRole('button', { name: 'GPU settings' })).not.toBeInTheDocument()
    expect(sidebar).toHaveTextContent('GPU')
    expect(sidebar).not.toHaveTextContent('VPN')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const select = await screen.findByRole('combobox', { name: 'GPU node and resource' })
    await waitFor(() => expect(select).toBeEnabled())
    fireEvent.change(select, { target: { value: JSON.stringify({ vendor: 'intel', node_name: 'gpu-node', resource_name: 'gpu.intel.com/i915' }) } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply GPU settings' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('plex', { vendor: 'intel', node_name: 'gpu-node', resource_name: 'gpu.intel.com/i915' }))
    await screen.findByText('plex GPU change queued')
    expect(screen.getByRole('button', { name: 'Apply GPU settings' })).toBeDisabled()
    expect(screen.getByText(/GPU change pending/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Disable GPU' }))
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('sends explicit null for disable using the existing queued update', async () => {
    mocks.plexInstalled = true
    mocks.update.mockResolvedValue({ ...queuedRestart, app_name: 'plex', operation: 'update' })
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable GPU' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Disable GPU' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('plex', null))
    expect(await screen.findByText('plex GPU change queued')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Disable GPU' })).toBeDisabled()
  })

  it('shows GPU update errors via the existing mutation', async () => {
    mocks.plexInstalled = true
    mocks.update.mockRejectedValue(new Error('unavailable'))
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable GPU' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Disable GPU' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('plex', null))
    expect(await screen.findByText(/Failed to change plex GPU settings: unavailable/)).toBeVisible()
  })

  it('hides GPU configuration without install permission and blocks changes while queued', async () => {
    mocks.plexInstalled = true
    mocks.canInstall = false
    const { unmount } = renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    expect(screen.queryByRole('combobox', { name: 'GPU node and resource' })).not.toBeInTheDocument()
    expect(mocks.getGpus).not.toHaveBeenCalled()
    unmount()
    mocks.canInstall = true
    mocks.getOperations.mockResolvedValue([{ ...queuedRestart, app_name: 'plex' }])
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Plex', level: 3 }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable GPU' })).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Apply GPU settings' })).toBeDisabled()
    expect(screen.getByText(/GPU change pending/)).toBeVisible()
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('AppsPage VPN assignment', () => {
  const provider = {
    id: 41,
    name: 'Fixture VPN',
    vpn_type: 'wireguard' as const,
    service_provider: null,
    enabled: true,
    kill_switch: true,
    firewall_outbound_subnets: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    app_count: 0,
  }
  const config = {
    app_name: 'sonarr',
    vpn_provider_id: 41,
    vpn_provider_name: 'Fixture VPN',
    kill_switch_override: null,
    effective_kill_switch: true,
    port_forwarding: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  beforeEach(() => {
    mocks.canRestart = true
    mocks.canViewVpn = true
    mocks.canManageVpn = true
    mocks.getOperations.mockReset()
    mocks.getOperations.mockResolvedValue([])
    mocks.listProviders.mockReset()
    mocks.listProviders.mockResolvedValue([provider])
    mocks.getVpnConfig.mockReset()
    mocks.getVpnConfig.mockResolvedValue(null)
    mocks.getPublicIp.mockReset()
    mocks.getForwardedPort.mockReset()
    mocks.assignVpn.mockReset()
    mocks.removeVpn.mockReset()
    mocks.refreshAppStatuses.mockReset()
  })

  it('invalidates deployment state after a VPN assignment is queued', async () => {
    mocks.assignVpn.mockResolvedValue({ ...config, operation_id: 'vpn-operation-1' })
    const { queryClient } = renderPage()
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')

    const providerSelect = await screen.findByDisplayValue('No VPN')
    fireEvent.change(providerSelect, { target: { value: '41' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Enable VPN' }))

    await waitFor(() => expect(mocks.assignVpn).toHaveBeenCalledWith('sonarr', {
      vpn_provider_id: 41,
      kill_switch_override: undefined,
      port_forwarding: false,
    }))
    await screen.findByText('VPN change queued')
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['app-operations'] })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['apps', 'states'] })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['apps', 'installed'] })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['monitoring', 'pods', 'sonarr'] })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['app-vpn-config', 'sonarr'] })
  })

  it('labels the database assignment as configured rather than active', async () => {
    mocks.getVpnConfig.mockResolvedValue(config)
    renderPage()

    expect(await screen.findByText('VPN configured via Fixture VPN (kill switch on)')).toBeVisible()
    expect(screen.queryByText(/VPN active via/)).not.toBeInTheDocument()
  })

  it('shows the IP reported by the VPN endpoint only for an assigned app', async () => {
    mocks.getVpnConfig.mockResolvedValue(config)
    mocks.getPublicIp.mockResolvedValue({ public_ip: '203.0.113.42' })
    renderPage()

    expect(await screen.findByText('VPN public IP: 203.0.113.42')).toBeVisible()
    expect(mocks.getPublicIp).toHaveBeenCalledWith('sonarr')
  })

  it('shows loading then unavailable when the VPN endpoint has no IP yet', async () => {
    mocks.getVpnConfig.mockResolvedValue(config)
    let resolveIp!: (value: { public_ip: string | null }) => void
    mocks.getPublicIp.mockReturnValue(new Promise<{ public_ip: string | null }>(resolve => { resolveIp = resolve }))
    renderPage()

    expect(await screen.findByText('VPN public IP: loading...')).toBeVisible()
    resolveIp({ public_ip: null })
    expect(await screen.findByText('VPN public IP: unavailable (VPN may still be connecting)')).toBeVisible()
  })

  it('shows an error instead of a previously cached IP when refreshing fails', async () => {
    mocks.getVpnConfig.mockResolvedValue(config)
    mocks.getPublicIp.mockResolvedValueOnce({ public_ip: '203.0.113.42' })
    const { queryClient } = renderPage()

    expect(await screen.findByText('VPN public IP: 203.0.113.42')).toBeVisible()
    mocks.getPublicIp.mockRejectedValueOnce(new Error('unavailable'))
    await queryClient.invalidateQueries({ queryKey: ['vpn-public-ip', 'sonarr'] })
    expect(await screen.findByText('VPN public IP: unable to retrieve (retrying...)')).toBeVisible()
    expect(screen.queryByText('VPN public IP: 203.0.113.42')).not.toBeInTheDocument()
  })

  it('does not request or display a VPN IP without an assignment or permission', async () => {
    const { unmount } = renderPage()
    await screen.findByDisplayValue('No VPN')
    expect(mocks.getPublicIp).not.toHaveBeenCalled()
    expect(screen.queryByText(/VPN public IP:/)).not.toBeInTheDocument()

    unmount()
    mocks.canViewVpn = false
    mocks.getVpnConfig.mockResolvedValue(config)
    renderPage()
    await screen.findByRole('heading', { name: 'Sonarr', level: 2 })
    expect(mocks.getPublicIp).not.toHaveBeenCalled()
    expect(screen.queryByText(/VPN public IP:/)).not.toBeInTheDocument()
  })

  it('shows pending status and disables VPN controls while an app operation is queued', async () => {
    mocks.getOperations.mockResolvedValue([queuedRestart])
    mocks.getVpnConfig.mockResolvedValue(config)
    renderPage()

    expect(await screen.findByRole('status')).toHaveTextContent('VPN change pending')
    expect(screen.getByRole('button', { name: 'Update VPN' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove VPN' })).toBeDisabled()
  })

  it('distinguishes loading, pending port zero, and an assigned forwarded port', async () => {
    mocks.getVpnConfig.mockResolvedValue({ ...config, port_forwarding: true })
    let resolvePort!: (value: { port: number }) => void
    mocks.getForwardedPort.mockReturnValueOnce(new Promise<{ port: number }>(resolve => { resolvePort = resolve }))
    const { queryClient } = renderPage()

    expect(await screen.findByText('Port forwarding: loading...')).toBeVisible()
    expect(mocks.getForwardedPort).toHaveBeenCalledWith('sonarr')

    resolvePort({ port: 0 })
    expect(await screen.findByText('Port forwarding: negotiating...')).toBeVisible()
    expect(screen.queryByText('Port forwarding: loading...')).not.toBeInTheDocument()

    mocks.getForwardedPort.mockResolvedValue({ port: 54321 })
    await queryClient.invalidateQueries({ queryKey: ['vpn-forwarded-port', 'sonarr'] })
    expect(await screen.findByText('Forwarded port: 54321')).toBeVisible()
  })

  it('shows a retrying error rather than negotiating after the forwarded-port request fails', async () => {
    mocks.getVpnConfig.mockResolvedValue({ ...config, port_forwarding: true })
    mocks.getForwardedPort.mockRejectedValueOnce(new Error('unavailable'))
    const { queryClient } = renderPage()

    expect(await screen.findByText('Port forwarding: unable to retrieve port (retrying...)')).toBeVisible()
    expect(screen.queryByText('Port forwarding: negotiating...')).not.toBeInTheDocument()

    mocks.getForwardedPort.mockResolvedValue({ port: 0 })
    await queryClient.invalidateQueries({ queryKey: ['vpn-forwarded-port', 'sonarr'] })
    expect(await screen.findByText('Port forwarding: negotiating...')).toBeVisible()
  })
})


describe('AppsPage compact view', () => {
  beforeEach(() => {
    mocks.showPlex = true
    mocks.plexInstalled = false
    mocks.canInstall = true
    mocks.getOperations.mockResolvedValue([])
    localStorage.clear()
  })

  it('switches to compact cards, keeps Open and Install on the card, and remembers the choice', async () => {
    const { unmount } = renderPage()
    await screen.findByRole('heading', { name: 'Sonarr', level: 3 })
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Compact' }))
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Open Sonarr' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Install Plex' }))
    expect(await screen.findByRole('dialog', { name: 'Install plex' })).toBeInTheDocument()

    unmount()
    renderPage()
    await screen.findByRole('heading', { name: 'Sonarr', level: 3 })
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('AppsPage automatic updates', () => {
  beforeEach(() => {
    mocks.showPlex = false
    mocks.plexInstalled = false
    mocks.canInstall = true
    mocks.sonarrState = {}
    mocks.setAutoUpdate.mockReset().mockResolvedValue({ ...appState, auto_update: false })
    mocks.getOperations.mockResolvedValue([])
    localStorage.clear()
  })

  async function openSonarr() {
    renderPage()
    fireEvent.click(await screen.findByRole('heading', { name: 'Sonarr', level: 3 }))
    return screen.getByRole('region', { name: 'Sonarr details' })
  }

  it('toggles automatic updates for the app', async () => {
    const panel = await openSonarr()
    const toggle = within(panel).getByRole('switch', { name: 'Automatic updates' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.setAutoUpdate).toHaveBeenCalledWith('sonarr', false))
  })

  it('does not let a viewer without install permission change it', async () => {
    mocks.canInstall = false
    const panel = await openSonarr()
    expect(within(panel).getByRole('switch', { name: 'Automatic updates' })).toBeDisabled()
  })

  it('flags a major update for review', async () => {
    mocks.sonarrState = { update_available: true, available_chart_version: '2.0.0', available_update_kind: 'major' }
    const panel = await openSonarr()
    expect(within(panel).getByText('Major update — review before updating')).toBeVisible()
  })

  it('does not flag a minor update as major', async () => {
    mocks.sonarrState = { update_available: true, available_chart_version: '1.1.0', available_update_kind: 'minor' }
    const panel = await openSonarr()
    expect(within(panel).queryByText('Major update — review before updating')).not.toBeInTheDocument()
  })
})

describe('AppsPage update all', () => {
  beforeEach(() => {
    mocks.showPlex = false
    mocks.plexInstalled = false
    mocks.canInstall = true
    mocks.sonarrState = {}
    mocks.getOperations.mockResolvedValue([])
    mocks.updateAll.mockReset()
    mocks.refreshAppStatuses.mockReset()
    localStorage.clear()
  })

  it('is hidden when nothing has an update', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Sonarr', level: 3 })
    expect(screen.queryByRole('button', { name: /Update all/ })).not.toBeInTheDocument()
  })

  it('queues every pending update after confirmation', async () => {
    mocks.sonarrState = { update_available: true, available_chart_version: '1.1.0' }
    mocks.updateAll.mockResolvedValue({ queued: [{ ...queuedRestart, id: 'update-1', operation: 'update' }], skipped: [] })
    const confirm = vi.fn().mockReturnValue(true)
    vi.stubGlobal('confirm', confirm)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Update all (1)' }))

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('sonarr'))
    await waitFor(() => expect(mocks.updateAll).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('1 update queued')).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('does nothing when the confirmation is declined', async () => {
    mocks.sonarrState = { update_available: true, available_chart_version: '1.1.0' }
    const confirm = vi.fn().mockReturnValue(false)
    vi.stubGlobal('confirm', confirm)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Update all (1)' }))

    expect(mocks.updateAll).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('leaves out apps that are already busy', async () => {
    mocks.sonarrState = { update_available: true, available_chart_version: '1.1.0' }
    mocks.getOperations.mockResolvedValue([queuedRestart])
    renderPage()
    await screen.findByRole('heading', { name: 'Sonarr', level: 3 })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Update all/ })).not.toBeInTheDocument())
  })

  it('is not offered without apps.install', async () => {
    mocks.canInstall = false
    mocks.sonarrState = { update_available: true, available_chart_version: '1.1.0' }
    renderPage()
    await screen.findByRole('heading', { name: 'Sonarr', level: 3 })
    expect(screen.queryByRole('button', { name: /Update all/ })).not.toBeInTheDocument()
  })
})
