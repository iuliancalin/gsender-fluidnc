import React, { useRef, useState } from 'react';
import {
    Plug,
    Unplug,
    FileCode2,
    CloudDownload,
    HardDrive,
    Wifi,
    Terminal as TerminalIcon,
    RotateCw,
    AlertTriangle,
    FolderOpen,
    LayoutDashboard,
    Cpu,
    CheckCircle2,
    ArrowRight,
} from 'lucide-react';
import cn from 'classnames';
import { Button } from 'app/components/Button';
import { useFluidNC } from './FluidNCContext';
import { ControllerStatus } from './core/services/controllerservice/ControllerService';
import { YamlConfigPanel } from './components/YamlConfigPanel';
import { FirmwareUpdatePanel } from './components/FirmwareUpdatePanel';
import { FileBrowserPanel } from './components/FileBrowserPanel';
import { WifiPanel } from './components/WifiPanel';
import { TerminalPanel } from './components/TerminalPanel';

export type FluidNCSubTab =
    | 'overview'
    | 'yaml'
    | 'firmware'
    | 'files'
    | 'wifi'
    | 'terminal';

export const FLUIDNC_NAV_ITEMS: {
    id: FluidNCSubTab;
    label: string;
    description: string;
    icon: React.ReactNode;
}[] = [
    {
        id: 'overview',
        label: 'Overview',
        description: 'Controller status, chip info, and quick actions',
        icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
        id: 'yaml',
        label: 'YAML Config',
        description: 'Visual & raw FluidNC YAML settings editor (works offline)',
        icon: <FileCode2 className="w-4 h-4" />,
    },
    {
        id: 'firmware',
        label: 'Firmware & Updates',
        description: 'Install or upgrade FluidNC directly from bdring/FluidNC',
        icon: <CloudDownload className="w-4 h-4" />,
    },
    {
        id: 'files',
        label: 'File Browser',
        description: 'Upload, download, and manage controller flash files',
        icon: <HardDrive className="w-4 h-4" />,
    },
    {
        id: 'wifi',
        label: 'WiFi',
        description: 'Configure STA/AP mode, SSID, password, and hostname',
        icon: <Wifi className="w-4 h-4" />,
    },
    {
        id: 'terminal',
        label: 'Terminal',
        description: 'Live FluidNC serial console and diagnostics',
        icon: <TerminalIcon className="w-4 h-4" />,
    },
];

interface FluidNCPanelProps {
    activeSection: FluidNCSubTab;
    onSelectSection: (section: FluidNCSubTab) => void;
}

export const FluidNCPanel: React.FC<FluidNCPanelProps> = ({
    activeSection,
    onSelectSection,
}) => {
    const {
        status,
        isConnecting,
        error,
        version,
        build,
        hasWiFi,
        hasErrors,
        stats,
        deviceInfo,
        previousGSenderPort,
        gSenderConnected,
        gSenderPort,
        connect,
        disconnect,
        hardReset,
        detectChipInfo,
        clearError,
    } = useFluidNC();

    const [bypassConnectScreen, setBypassConnectScreen] = useState(false);
    const [pendingYamlFilename, setPendingYamlFilename] = useState<
        string | null
    >(null);
    const [pendingLocalYaml, setPendingLocalYaml] = useState<{
        name: string;
        path?: string;
        content: string;
    } | null>(null);

    const quickYamlInputRef = useRef<HTMLInputElement>(null);

    const isConnected = status === ControllerStatus.CONNECTED;
    const isUnknownDevice = status === ControllerStatus.UNKNOWN_DEVICE;
    const hasOpenSession = isConnected || isUnknownDevice;

    const handleQuickOpenLocalYaml = (
        e: React.ChangeEvent<HTMLInputElement>,
    ) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const nativePath = (file as File & { path?: string }).path;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const content = String(ev.target?.result ?? '');
            setPendingLocalYaml({ name: file.name, path: nativePath, content });
            setBypassConnectScreen(true);
            onSelectSection('yaml');
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    // Show centered Connect hero screen when not yet connected and user is on Overview without bypassing
    const showConnectHero =
        !hasOpenSession && !bypassConnectScreen && activeSection === 'overview';

    if (showConnectHero) {
        return (
            <div className="w-full h-full px-8 py-8 pb-28 overflow-y-auto flex flex-col items-center justify-center">
                <input
                    ref={quickYamlInputRef}
                    type="file"
                    accept=".yaml,.yml"
                    className="hidden"
                    onChange={handleQuickOpenLocalYaml}
                />

                <div className="w-full max-w-xl rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-darker p-8 shadow-sm flex flex-col items-center text-center gap-5">
                    <div className="w-14 h-14 rounded-2xl bg-robin-100 dark:bg-robin-950/60 border border-robin-200 dark:border-robin-800 flex items-center justify-center">
                        <Cpu className="w-7 h-7 text-robin-600 dark:text-robin-400" />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <h2 className="text-xl font-bold dark:text-white">
                            Connect to FluidNC Controller
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            Select your USB serial port to configure YAML
                            settings offline, browse flash files, manage WiFi,
                            or update FluidNC firmware from{' '}
                            <span className="font-mono text-xs">
                                bdring/FluidNC
                            </span>
                            .
                        </p>
                    </div>

                    {/* Conflict warning when gSender is holding a COM port */}
                    {gSenderConnected && gSenderPort && (
                        <div className="w-full flex items-start gap-3 p-3.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-left text-xs text-amber-900 dark:text-amber-200">
                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            <span>
                                gSender is currently connected to{' '}
                                <strong>{gSenderPort}</strong>. Clicking below
                                will temporarily disconnect gSender so FluidNC
                                can access the USB port without conflict (you
                                can reconnect in one click when finished).
                            </span>
                        </div>
                    )}

                    {error && (
                        <div className="w-full flex items-center justify-between gap-2 p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-left text-xs text-red-700 dark:text-red-300">
                            <div className="flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                            <button
                                type="button"
                                onClick={clearError}
                                className="underline shrink-0"
                            >
                                Dismiss
                            </button>
                        </div>
                    )}

                    <Button
                        variant="primary"
                        size="lg"
                        onClick={() => connect('')}
                        disabled={isConnecting}
                        icon={<Plug className="w-4 h-4" />}
                        className="w-full max-w-xs justify-center"
                    >
                        {isConnecting
                            ? 'Connecting...'
                            : gSenderConnected && gSenderPort
                              ? `Disconnect ${gSenderPort} & Connect FluidNC`
                              : 'Connect USB Serial Port'}
                    </Button>

                    <div className="w-full border-t border-gray-200 dark:border-gray-700 pt-4 flex flex-wrap items-center justify-center gap-2">
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => quickYamlInputRef.current?.click()}
                            icon={<FolderOpen className="w-4 h-4" />}
                        >
                            Open Local YAML Offline
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setBypassConnectScreen(true)}
                            icon={<ArrowRight className="w-4 h-4" />}
                        >
                            Browse Installer UI
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    const statusBadge = isConnected
        ? {
              label: version ? `FluidNC ${version}` : 'Connected',
              cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
          }
        : isUnknownDevice
          ? {
                label: 'Port Open (Flash Mode Ready)',
                cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
            }
          : isConnecting
            ? {
                  label: 'Connecting...',
                  cls: 'bg-robin-100 text-robin-800 dark:bg-robin-900 dark:text-robin-200',
              }
            : {
                  label: 'Offline / Not Connected',
                  cls: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
              };

    return (
        <div className="px-8 max-xl:px-4 py-5 pb-28 flex flex-col gap-5 overflow-y-scroll h-full">
            {/* Compact Status & Connection Bar */}
            <div className="p-3.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-bold dark:text-white">
                        FluidNC
                    </span>
                    <span
                        className={cn(
                            'px-2.5 py-0.5 rounded-full text-xs font-semibold',
                            statusBadge.cls,
                        )}
                    >
                        {statusBadge.label}
                    </span>
                    {stats?.ip && (
                        <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                            IP: {stats.ip}
                        </span>
                    )}
                    {hasErrors && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                            <AlertTriangle className="w-3 h-3" />
                            Startup Errors
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {!hasOpenSession ? (
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={() => connect('')}
                            disabled={isConnecting}
                            icon={<Plug className="w-3.5 h-3.5" />}
                        >
                            {isConnecting
                                ? 'Connecting...'
                                : gSenderConnected && gSenderPort
                                  ? `Release ${gSenderPort} & Connect`
                                  : 'Connect USB'}
                        </Button>
                    ) : (
                        <>
                            {isConnected && (
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => hardReset()}
                                    icon={<RotateCw className="w-3.5 h-3.5" />}
                                >
                                    Restart
                                </Button>
                            )}
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => disconnect(false)}
                                icon={<Unplug className="w-3.5 h-3.5" />}
                            >
                                Disconnect
                            </Button>
                            {previousGSenderPort && (
                                <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={() => disconnect(true)}
                                    icon={<Plug className="w-3.5 h-3.5" />}
                                >
                                    Reconnect gSender ({previousGSenderPort})
                                </Button>
                            )}
                        </>
                    )}
                </div>
            </div>

            {error && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 shrink-0">
                    <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={clearError}
                        className="underline font-medium shrink-0"
                    >
                        Dismiss
                    </button>
                </div>
            )}

            {/* Overview Dashboard */}
            {activeSection === 'overview' && (
                <div className="flex flex-col gap-5">
                    {/* Controller Summary */}
                    <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                            {isConnected ? (
                                <CheckCircle2 className="w-6 h-6 text-green-500 mt-0.5 shrink-0" />
                            ) : (
                                <Cpu className="w-6 h-6 text-robin-500 mt-0.5 shrink-0" />
                            )}
                            <div className="flex flex-col gap-1">
                                <span className="text-sm font-semibold dark:text-white">
                                    {isConnected
                                        ? `Connected to FluidNC ${version || ''}`
                                        : 'FluidNC Installer Dashboard (Offline Mode)'}
                                </span>
                                <span className="text-xs text-gray-500 dark:text-gray-400">
                                    {build
                                        ? `Build: ${build}${hasWiFi ? ' • WiFi enabled' : ''}`
                                        : 'Connect a FluidNC controller over USB, or open a local YAML file in YAML Config.'}
                                </span>
                                {deviceInfo && (
                                    <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                                        {deviceInfo.description} •{' '}
                                        {deviceInfo.flashSize} • MAC{' '}
                                        {deviceInfo.mac}
                                    </span>
                                )}
                            </div>
                        </div>
                        {hasOpenSession && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => detectChipInfo()}
                                icon={<Cpu className="w-4 h-4" />}
                            >
                                Read ESP32 Chip Info
                            </Button>
                        )}
                    </div>

                    {/* Quick Action Cards (like installer.fluidnc.com home) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {FLUIDNC_NAV_ITEMS.filter((i) => i.id !== 'overview').map(
                            (item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => onSelectSection(item.id)}
                                    className="flex flex-col items-start gap-2.5 p-5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark hover:border-robin-500 dark:hover:border-robin-500 hover:bg-robin-50/40 dark:hover:bg-dark-darker transition text-left"
                                >
                                    <div className="p-2 rounded-lg bg-robin-100 dark:bg-robin-950/60 text-robin-600 dark:text-robin-400">
                                        {item.icon}
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        <span className="text-sm font-semibold dark:text-white">
                                            {item.label}
                                        </span>
                                        <span className="text-xs text-gray-500 dark:text-gray-400">
                                            {item.description}
                                        </span>
                                    </div>
                                </button>
                            ),
                        )}
                    </div>
                </div>
            )}

            {activeSection === 'yaml' && (
                <YamlConfigPanel
                    initialFilename={pendingYamlFilename}
                    onClearInitialFilename={() => setPendingYamlFilename(null)}
                    initialLocalYaml={pendingLocalYaml}
                    onClearInitialLocalYaml={() => setPendingLocalYaml(null)}
                />
            )}
            {activeSection === 'firmware' && <FirmwareUpdatePanel />}
            {activeSection === 'files' && (
                <FileBrowserPanel
                    onEditYaml={(filename) => {
                        setPendingYamlFilename(filename);
                        onSelectSection('yaml');
                    }}
                />
            )}
            {activeSection === 'wifi' && <WifiPanel />}
            {activeSection === 'terminal' && <TerminalPanel />}
        </div>
    );
};
