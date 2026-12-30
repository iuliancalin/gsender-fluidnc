import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    CloudDownload,
    Cpu,
    HardDriveUpload,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    Sparkles,
    WifiOff,
    Zap,
} from 'lucide-react';
import { Button } from 'app/components/Button';
import { Progress } from 'app/components/shadcn/Progress';
import { Switch } from 'app/components/shadcn/Switch';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from 'app/components/shadcn/Select';
import { toast } from 'app/lib/toaster';
import { useFluidNC } from '../FluidNCContext';
import {
    FirmwareChoice,
    GithubRelease,
    GithubReleaseManifest,
    GithubService,
} from '../core/services/GitHubService';
import { InstallService, InstallerState } from '../core/services/InstallService';
import { FlashProgress } from '../core/services/FlashService';
import { ControllerStatus } from '../core/services/controllerservice/ControllerService';

const BAUD_RATES = [921600, 460800, 230400, 115200];

const STATE_LABELS: Record<InstallerState, string> = {
    [InstallerState.SELECT_PACKAGE]: 'Ready',
    [InstallerState.DOWNLOADING]: 'Downloading firmware images...',
    [InstallerState.CHECKING_SIGNATURES]: 'Verifying SHA-256 signatures...',
    [InstallerState.ENTER_FLASH_MODE]: 'Connecting to ESP32 bootloader...',
    [InstallerState.FLASHING]: 'Flashing firmware to ESP32...',
    [InstallerState.RESTARTING]: 'Restarting controller...',
    [InstallerState.UPLOADING_FILES]: 'Uploading extra files...',
    [InstallerState.DONE]: 'Firmware installation complete!',
    [InstallerState.ERROR]: 'Flashing failed',
};

function normalizeVersion(v?: string | null): string {
    if (!v) return '';
    return v.trim().replace(/^v/i, '');
}

export const FirmwareUpdatePanel: React.FC = () => {
    const {
        serialPort,
        controllerService,
        status,
        version: currentVersion,
        build: currentBuild,
        deviceInfo,
        detectChipInfo,
        refreshStats,
    } = useFluidNC();

    const hasSerialPort = Boolean(serialPort);
    const isConnected = status === ControllerStatus.CONNECTED;

    const githubService = useMemo(() => new GithubService(), []);

    const [releases, setReleases] = useState<GithubRelease[]>([]);
    const [includePrereleases, setIncludePrereleases] = useState(false);
    const [loadingReleases, setLoadingReleases] = useState(false);
    const [offlineError, setOfflineError] = useState<string | null>(null);

    const [selectedReleaseId, setSelectedReleaseId] = useState<string>('');
    const [manifest, setManifest] = useState<GithubReleaseManifest | null>(
        null,
    );
    const [loadingManifest, setLoadingManifest] = useState(false);

    // Choice path traversal through manifest.installable.choices
    const [choicePath, setChoicePath] = useState<number[]>([]);
    const [baudRate, setBaudRate] = useState<number>(921600);

    // Flashing state
    const [installerState, setInstallerState] = useState<InstallerState>(
        InstallerState.SELECT_PACKAGE,
    );
    const [flashProgress, setFlashProgress] = useState<FlashProgress | null>(
        null,
    );
    const [flashLog, setFlashLog] = useState<string>('');
    const [flashError, setFlashError] = useState<string | null>(null);
    const [isFlashing, setIsFlashing] = useState(false);

    // Local .bin flashing
    const localBinInputRef = useRef<HTMLInputElement>(null);
    const [localBinFile, setLocalBinFile] = useState<File | null>(null);

    const selectedRelease = useMemo(
        () => releases.find((r) => String(r.id) === selectedReleaseId) || null,
        [releases, selectedReleaseId],
    );

    const latestRelease = releases[0] || null;
    const hasUpdateAvailable = useMemo(() => {
        if (!currentVersion || !latestRelease) return false;
        const cur = normalizeVersion(currentVersion);
        const latest = normalizeVersion(latestRelease.name);
        return Boolean(cur && latest && cur !== latest);
    }, [currentVersion, latestRelease]);

    const fetchReleases = useCallback(async () => {
        setLoadingReleases(true);
        setOfflineError(null);
        try {
            const list = await githubService.getReleases(includePrereleases);
            setReleases(list);
            if (list.length > 0) {
                setSelectedReleaseId((prev) =>
                    list.some((r) => String(r.id) === prev)
                        ? prev
                        : String(list[0].id),
                );
            }
        } catch (err) {
            console.warn('Could not fetch FluidNC releases:', err);
            setOfflineError(
                'Unable to reach GitHub (offline or rate-limited). You can still flash a local .bin firmware file below.',
            );
        } finally {
            setLoadingReleases(false);
        }
    }, [githubService, includePrereleases]);

    useEffect(() => {
        fetchReleases();
    }, [fetchReleases]);

    // Load manifest when selected release changes
    useEffect(() => {
        if (!selectedRelease) {
            setManifest(null);
            return;
        }
        let cancelled = false;
        setLoadingManifest(true);
        setManifest(null);
        setChoicePath([]);
        githubService
            .getReleaseManifest(selectedRelease)
            .then((m) => {
                if (!cancelled) {
                    setManifest(m);
                    // Pre-select first option at each choice level
                    const defaultPath: number[] = [];
                    let node: FirmwareChoice | undefined = m.installable;
                    while (node?.choices && node.choices.length > 0) {
                        defaultPath.push(0);
                        node = node.choices[0];
                    }
                    setChoicePath(defaultPath);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    console.error('Failed to fetch release manifest:', err);
                    toast.error(
                        `Could not load release manifest for ${selectedRelease.name}`,
                        { position: 'bottom-right' },
                    );
                }
            })
            .finally(() => {
                if (!cancelled) setLoadingManifest(false);
            });
        return () => {
            cancelled = true;
        };
    }, [githubService, selectedRelease]);

    // Build levels of choices from manifest.installable
    const choiceLevels = useMemo(() => {
        const levels: { label: string; options: FirmwareChoice[]; selectedIndex: number }[] = [];
        if (!manifest?.installable) return levels;
        let current: FirmwareChoice | undefined = manifest.installable;
        let depth = 0;
        while (current?.choices && current.choices.length > 0) {
            const idx = Math.min(
                choicePath[depth] ?? 0,
                current.choices.length - 1,
            );
            levels.push({
                label: current['choice-name'] || `Option ${depth + 1}`,
                options: current.choices,
                selectedIndex: idx,
            });
            current = current.choices[idx];
            depth++;
        }
        return levels;
    }, [manifest, choicePath]);

    const resolvedChoice: FirmwareChoice | null = useMemo(() => {
        if (!manifest?.installable) return null;
        let current: FirmwareChoice | undefined = manifest.installable;
        for (const idx of choicePath) {
            if (!current?.choices || !current.choices[idx]) break;
            current = current.choices[idx];
        }
        return current || null;
    }, [manifest, choicePath]);

    const handleChoiceChange = (depth: number, newIndex: number) => {
        if (!manifest?.installable) return;
        const nextPath = choicePath.slice(0, depth);
        nextPath.push(newIndex);
        let node: FirmwareChoice | undefined = manifest.installable;
        for (const idx of nextPath) {
            node = node?.choices?.[idx];
        }
        while (node?.choices && node.choices.length > 0) {
            nextPath.push(0);
            node = node.choices[0];
        }
        setChoicePath(nextPath);
    };

    const prepareForFlashing = async () => {
        // Close active serial reader before esptool-js takes over the native WebSerial port
        if (controllerService && serialPort?.isOpen()) {
            await controllerService.disconnect(false);
        } else if (serialPort?.isOpen()) {
            await serialPort.close();
        }
    };

    const reconnectAfterFlashing = async () => {
        if (controllerService) {
            try {
                await new Promise((r) => setTimeout(r, 1500));
                await controllerService.connect();
                await refreshStats();
            } catch (err) {
                console.warn('Auto-reconnect after flash failed:', err);
            }
        }
    };

    const handleFlashGitHubRelease = async () => {
        if (!serialPort || !selectedRelease || !manifest || !resolvedChoice) {
            return;
        }
        setIsFlashing(true);
        setFlashError(null);
        setFlashLog('');
        setFlashProgress(null);

        try {
            await prepareForFlashing();
            await InstallService.installChoice(
                githubService,
                selectedRelease,
                serialPort,
                manifest,
                resolvedChoice,
                (p) => setFlashProgress(p),
                (s) => setInstallerState(s),
                (line) => setFlashLog((prev) => prev + line),
                baudRate,
            );
            setInstallerState(InstallerState.DONE);
            toast.success(
                `FluidNC ${selectedRelease.name} flashed successfully!`,
                { position: 'bottom-right' },
            );
            await reconnectAfterFlashing();
        } catch (err: unknown) {
            const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : 'Flashing failed';
            setFlashError(msg);
            setInstallerState(InstallerState.ERROR);
            toast.error(msg, { position: 'bottom-right' });
        } finally {
            setIsFlashing(false);
        }
    };

    const handleFlashLocalBin = async () => {
        if (!serialPort || !localBinFile) return;
        setIsFlashing(true);
        setFlashError(null);
        setFlashLog('');
        setFlashProgress(null);

        try {
            const arrayBuffer = await localBinFile.arrayBuffer();
            const bytes = new Uint8Array(arrayBuffer);
            await prepareForFlashing();
            await InstallService.installImage(
                serialPort,
                bytes,
                (p) => setFlashProgress(p),
                (s) => setInstallerState(s),
                (line) => setFlashLog((prev) => prev + line),
                baudRate,
            );
            setInstallerState(InstallerState.DONE);
            toast.success(`Flashed ${localBinFile.name} successfully!`, {
                position: 'bottom-right',
            });
            await reconnectAfterFlashing();
        } catch (err: unknown) {
            const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : 'Flashing failed';
            setFlashError(msg);
            setInstallerState(InstallerState.ERROR);
            toast.error(msg, { position: 'bottom-right' });
        } finally {
            setIsFlashing(false);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            {/* Current Controller & Update Status Card */}
            <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                    <Cpu className="w-6 h-6 text-robin-500 mt-0.5 shrink-0" />
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm dark:text-white">
                                Installed Firmware:{' '}
                                {currentVersion || (isConnected ? 'Unknown' : 'Not connected')}
                            </span>
                            {hasUpdateAvailable && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-robin-100 text-robin-800 dark:bg-robin-900 dark:text-robin-200">
                                    <Sparkles className="w-3 h-3" />
                                    Update available: {latestRelease?.name}
                                </span>
                            )}
                            {currentVersion &&
                                latestRelease &&
                                !hasUpdateAvailable && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Up to date
                                    </span>
                                )}
                        </div>
                        {currentBuild && (
                            <span className="text-xs text-gray-500 dark:text-gray-400">
                                Build: {currentBuild}
                            </span>
                        )}
                        {deviceInfo && (
                            <span className="text-xs text-gray-500 dark:text-gray-400">
                                Chip: {deviceInfo.description} • Flash:{' '}
                                {deviceInfo.flashSize} • MAC: {deviceInfo.mac}
                            </span>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => detectChipInfo()}
                        disabled={!hasSerialPort || isFlashing}
                        icon={<Cpu className="w-4 h-4" />}
                    >
                        Detect ESP32 Chip
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={fetchReleases}
                        disabled={loadingReleases || isFlashing}
                        icon={<RefreshCw className="w-4 h-4" />}
                    >
                        Check Updates
                    </Button>
                </div>
            </div>

            {/* Online FluidNC Releases (bdring/FluidNC) */}
            <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <CloudDownload className="w-5 h-5 text-robin-500" />
                        <h3 className="text-sm font-semibold dark:text-white">
                            Official FluidNC Releases (bdring/FluidNC)
                        </h3>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                        <Switch
                            checked={includePrereleases}
                            onCheckedChange={setIncludePrereleases}
                            disabled={isFlashing}
                        />
                        Include pre-releases
                    </label>
                </div>

                {offlineError ? (
                    <div className="flex items-center gap-2 p-3 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                        <WifiOff className="w-4 h-4 shrink-0" />
                        <span>{offlineError}</span>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                    FluidNC Version
                                </label>
                                <Select
                                    value={selectedReleaseId}
                                    onValueChange={setSelectedReleaseId}
                                    disabled={loadingReleases || isFlashing}
                                >
                                    <SelectTrigger className="bg-white dark:bg-dark-darker">
                                        <SelectValue
                                            placeholder={
                                                loadingReleases
                                                    ? 'Loading releases...'
                                                    : 'Select release'
                                            }
                                        />
                                    </SelectTrigger>
                                    <SelectContent className="bg-white dark:bg-dark">
                                        {releases.map((r) => (
                                            <SelectItem
                                                key={r.id}
                                                value={String(r.id)}
                                            >
                                                {r.name}
                                                {r.prerelease
                                                    ? ' (Pre-release)'
                                                    : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                    Flash Baud Rate
                                </label>
                                <Select
                                    value={String(baudRate)}
                                    onValueChange={(v) =>
                                        setBaudRate(Number(v))
                                    }
                                    disabled={isFlashing}
                                >
                                    <SelectTrigger className="bg-white dark:bg-dark-darker">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="bg-white dark:bg-dark">
                                        {BAUD_RATES.map((rate) => (
                                            <SelectItem
                                                key={rate}
                                                value={String(rate)}
                                            >
                                                {rate} baud
                                                {rate === 921600
                                                    ? ' (Fastest)'
                                                    : rate === 115200
                                                      ? ' (Most reliable)'
                                                      : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* Dynamic Manifest Choice Selectors (MCU, WiFi/BT, Fresh vs Upgrade) */}
                        {loadingManifest && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Loading installation options...
                            </p>
                        )}

                        {choiceLevels.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {choiceLevels.map((level, depth) => (
                                    <div
                                        key={`${level.label}-${depth}`}
                                        className="flex flex-col gap-1.5"
                                    >
                                        <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                            {level.label}
                                        </label>
                                        <Select
                                            value={String(level.selectedIndex)}
                                            onValueChange={(v) =>
                                                handleChoiceChange(
                                                    depth,
                                                    Number(v),
                                                )
                                            }
                                            disabled={isFlashing}
                                        >
                                            <SelectTrigger className="bg-white dark:bg-dark-darker">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="bg-white dark:bg-dark">
                                                {level.options.map(
                                                    (opt, idx) => (
                                                        <SelectItem
                                                            key={`${opt.name}-${idx}`}
                                                            value={String(idx)}
                                                        >
                                                            {opt.name}
                                                        </SelectItem>
                                                    ),
                                                )}
                                            </SelectContent>
                                        </Select>
                                        {level.options[level.selectedIndex]
                                            ?.description && (
                                            <span className="text-xs text-gray-500 dark:text-gray-400">
                                                {
                                                    level.options[
                                                        level.selectedIndex
                                                    ].description
                                                }
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        {resolvedChoice?.erase && (
                            <div className="flex items-center gap-2 p-2.5 rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="w-4 h-4 shrink-0" />
                                <span>
                                    This option will erase flash memory
                                    (including config.yaml). Back up your YAML
                                    config first if you want to keep it.
                                </span>
                            </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-800">
                            <span className="text-xs text-gray-500 dark:text-gray-400">
                                {!hasSerialPort
                                    ? 'Connect to your FluidNC controller above to enable flashing.'
                                    : resolvedChoice?.images
                                      ? `Ready to flash ${resolvedChoice.images.length} image(s) for ${selectedRelease?.name}`
                                      : 'Select firmware options above'}
                            </span>
                            <Button
                                variant="primary"
                                onClick={handleFlashGitHubRelease}
                                disabled={
                                    !hasSerialPort ||
                                    !resolvedChoice?.images?.length ||
                                    isFlashing
                                }
                                icon={<Zap className="w-4 h-4" />}
                            >
                                {isFlashing
                                    ? 'Flashing...'
                                    : `Install ${selectedRelease?.name || 'FluidNC'}`}
                            </Button>
                        </div>
                    </>
                )}
            </div>

            {/* Offline Local .bin Flasher */}
            <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <HardDriveUpload className="w-5 h-5 text-robin-500 shrink-0" />
                    <div className="flex flex-col">
                        <span className="text-sm font-semibold dark:text-white">
                            Offline Local Firmware (.bin)
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                            {localBinFile
                                ? `Selected: ${localBinFile.name} (${Math.round(localBinFile.size / 1024)} KB)`
                                : 'Flash a local firmware.bin image at offset 0x10000 without internet.'}
                        </span>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        ref={localBinInputRef}
                        type="file"
                        accept=".bin"
                        className="hidden"
                        onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            setLocalBinFile(f);
                        }}
                    />
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => localBinInputRef.current?.click()}
                        disabled={isFlashing}
                    >
                        Choose .bin
                    </Button>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={handleFlashLocalBin}
                        disabled={!hasSerialPort || !localBinFile || isFlashing}
                        icon={<Zap className="w-4 h-4" />}
                    >
                        Flash Local .bin
                    </Button>
                </div>
            </div>

            {/* Live Progress & esptool Log */}
            {(isFlashing ||
                installerState !== InstallerState.SELECT_PACKAGE ||
                flashLog) && (
                <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker flex flex-col gap-3">
                    <div className="flex items-center justify-between text-xs font-semibold">
                        <span
                            className={
                                installerState === InstallerState.ERROR
                                    ? 'text-red-600 dark:text-red-400'
                                    : installerState === InstallerState.DONE
                                      ? 'text-green-600 dark:text-green-400'
                                      : 'text-robin-600 dark:text-robin-300'
                            }
                        >
                            {STATE_LABELS[installerState]}
                        </span>
                        {flashProgress && (
                            <span className="text-gray-600 dark:text-gray-300">
                                {flashProgress.fileName} (
                                {flashProgress.fileIndex + 1}/
                                {flashProgress.fileCount}) —{' '}
                                {flashProgress.fileProgress}%
                            </span>
                        )}
                    </div>

                    {flashProgress && (
                        <Progress
                            value={flashProgress.fileProgress}
                            className="h-2"
                        />
                    )}

                    {flashError && (
                        <div className="text-xs text-red-600 dark:text-red-400 font-medium">
                            {flashError}
                        </div>
                    )}

                    {flashLog && (
                        <pre className="p-3 rounded bg-dark-darker text-gray-200 font-mono text-xs max-h-48 overflow-y-auto whitespace-pre-wrap">
                            {flashLog}
                        </pre>
                    )}
                </div>
            )}
        </div>
    );
};
