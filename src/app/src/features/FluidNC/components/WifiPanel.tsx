import React, { useCallback, useEffect, useState } from 'react';
import { Wifi, RefreshCw, Save } from 'lucide-react';
import { Button } from 'app/components/Button';
import { Input } from 'app/components/shadcn/Input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from 'app/components/shadcn/Select';
import { toast } from 'app/lib/toaster';
import { useFluidNC } from '../FluidNCContext';
import { ControllerStatus } from '../core/services/controllerservice/ControllerService';
import {
    GetAccessPointListCommand,
    AccessPoint,
} from '../core/services/controllerservice/commands/GetAccessPointListCommand';
import { GetSettingsCommand } from '../core/services/controllerservice/commands/GetSettingsCommand';

export const WifiPanel: React.FC = () => {
    const { controllerService, status, stats, hasWiFi, refreshStats } =
        useFluidNC();
    const isConnected = status === ControllerStatus.CONNECTED;

    const [wifiMode, setWifiMode] = useState<string>('STA>AP');
    const [staSsid, setStaSsid] = useState<string>('');
    const [staPassword, setStaPassword] = useState<string>('');
    const [hostname, setHostname] = useState<string>('fluidnc');
    const [accessPoints, setAccessPoints] = useState<AccessPoint[]>([]);
    const [loading, setLoading] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [saving, setSaving] = useState(false);

    const loadWifiSettings = useCallback(async () => {
        if (!controllerService || !isConnected) return;
        setLoading(true);
        try {
            const cmd = await controllerService.send(
                new GetSettingsCommand(),
                5000,
            );
            const settings = cmd.result();
            const findVal = (key: string) => {
                if (!settings) return undefined;
                for (const [k, v] of settings.entries()) {
                    if (k.toLowerCase() === key.toLowerCase()) {
                        return v;
                    }
                }
                return undefined;
            };

            const mode = findVal('WiFi/Mode');
            const ssid = findVal('Sta/SSID');
            const host = findVal('Hostname');
            if (mode) setWifiMode(mode);
            if (ssid !== undefined) setStaSsid(ssid);
            if (host) setHostname(host);
            await refreshStats();
        } catch (err) {
            console.warn('Could not load WiFi settings:', err);
        } finally {
            setLoading(false);
        }
    }, [controllerService, isConnected, refreshStats]);

    useEffect(() => {
        if (isConnected) {
            loadWifiSettings();
        }
    }, [isConnected, loadWifiSettings]);

    const handleScan = async () => {
        if (!controllerService || !isConnected) return;
        setScanning(true);
        try {
            const cmd = await controllerService.send(
                new GetAccessPointListCommand(),
                15000,
            );
            setAccessPoints(cmd.result() || []);
        } catch (err) {
            toast.error('WiFi scan failed or timed out', {
                position: 'bottom-right',
            });
        } finally {
            setScanning(false);
        }
    };

    const handleSaveWifi = async () => {
        if (!controllerService || !isConnected) return;
        setSaving(true);
        try {
            const commands = [
                `$WiFi/Mode=${wifiMode}`,
                `$Hostname=${hostname}`,
                `$Sta/SSID=${staSsid}`,
            ];
            if (staPassword) {
                commands.push(`$Sta/Password=${staPassword}`);
            }
            for (const c of commands) {
                await controllerService.serialPort.writeln(c);
                await new Promise((r) => setTimeout(r, 150));
            }
            setStaPassword('');
            toast.success(
                'WiFi settings saved. Restart the controller to apply.',
                { position: 'bottom-right' },
            );
            await refreshStats();
        } catch (err) {
            toast.error('Failed to save WiFi settings', {
                position: 'bottom-right',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <Wifi className="w-5 h-5 text-robin-500" />
                    <div className="flex flex-col">
                        <span className="text-sm font-semibold dark:text-white">
                            FluidNC WiFi Configuration
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                            {isConnected
                                ? stats?.ip
                                    ? `Connected IP: ${stats.ip} • Mode: ${stats.currentWifiMode || wifiMode}`
                                    : hasWiFi
                                      ? `Mode: ${stats?.currentWifiMode || wifiMode}`
                                      : 'Firmware build may not include WiFi'
                                : 'Connect to your FluidNC controller to manage WiFi settings'}
                        </span>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={loadWifiSettings}
                        disabled={!isConnected || loading}
                        icon={<RefreshCw className="w-4 h-4" />}
                    >
                        Refresh
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleScan}
                        disabled={!isConnected || scanning}
                    >
                        {scanning ? 'Scanning...' : 'Scan Networks'}
                    </Button>
                </div>
            </div>

            <div className="p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                        WiFi Mode
                    </label>
                    <Select
                        value={wifiMode}
                        onValueChange={setWifiMode}
                        disabled={!isConnected || saving}
                    >
                        <SelectTrigger className="bg-white dark:bg-dark-darker">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-white dark:bg-dark">
                            <SelectItem value="Off">Off</SelectItem>
                            <SelectItem value="STA">STA (Client)</SelectItem>
                            <SelectItem value="AP">AP (Access Point)</SelectItem>
                            <SelectItem value="STA>AP">
                                STA&gt;AP (Client, fallback to AP)
                            </SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                        Hostname
                    </label>
                    <Input
                        value={hostname}
                        onChange={(e) => setHostname(e.target.value)}
                        disabled={!isConnected || saving}
                        className="bg-white dark:bg-dark-darker dark:text-white"
                    />
                </div>

                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                        WiFi Network (SSID)
                    </label>
                    <Input
                        value={staSsid}
                        onChange={(e) => setStaSsid(e.target.value)}
                        disabled={!isConnected || saving}
                        placeholder="Network name"
                        className="bg-white dark:bg-dark-darker dark:text-white"
                    />
                </div>

                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                        WiFi Password (leave blank to keep existing)
                    </label>
                    <Input
                        type="password"
                        value={staPassword}
                        onChange={(e) => setStaPassword(e.target.value)}
                        disabled={!isConnected || saving}
                        placeholder="••••••••"
                        className="bg-white dark:bg-dark-darker dark:text-white"
                    />
                </div>

                {accessPoints.length > 0 && (
                    <div className="md:col-span-2 flex flex-col gap-2">
                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                            Nearby Networks (click to fill SSID):
                        </span>
                        <div className="flex flex-wrap gap-2">
                            {accessPoints.map((ap, i) => (
                                <button
                                    key={`${ap.ssid}-${i}`}
                                    type="button"
                                    onClick={() => setStaSsid(ap.ssid)}
                                    className="px-2.5 py-1 rounded-md text-xs border border-gray-200 dark:border-gray-700 hover:border-robin-500 hover:bg-robin-50 dark:hover:bg-dark-lighter dark:text-gray-200 transition"
                                >
                                    {ap.ssid} ({ap.signal}%)
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="md:col-span-2 flex justify-end pt-2 border-t border-gray-100 dark:border-gray-800">
                    <Button
                        variant="primary"
                        onClick={handleSaveWifi}
                        disabled={!isConnected || saving}
                        icon={<Save className="w-4 h-4" />}
                    >
                        Save WiFi Settings
                    </Button>
                </div>
            </div>
        </div>
    );
};
