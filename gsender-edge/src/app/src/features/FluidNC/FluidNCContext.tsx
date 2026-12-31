import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from 'react';
import isElectron from 'is-electron';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import controller from 'app/lib/controller';
import { toast } from 'app/lib/toaster';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from 'app/components/shadcn/Dialog';
import { Button } from 'app/components/Button';
import { SerialPort, SerialPortEvent } from './core/utils/serialport/SerialPort';
import { NativeSerialPort } from './core/utils/serialport/typings';
import {
    ControllerService,
    ControllerStatus,
} from './core/services/controllerservice/ControllerService';
import { DeviceInfo } from './core/utils/flash';
import { Stats } from './core/services/controllerservice/commands/GetStatsCommand';

export interface ElectronSerialPortItem {
    portId: string;
    portName: string;
    displayName: string;
    vendorId?: string;
    productId?: string;
    serialNumber?: string;
}

export interface FluidNCContextValue {
    serialPort: SerialPort | null;
    controllerService: ControllerService | null;
    status: ControllerStatus;
    isConnecting: boolean;
    error: string | null;
    version: string | null;
    build: string | null;
    hasWiFi: boolean;
    hasErrors: boolean;
    startupLines: string[];
    stats: Stats | null;
    deviceInfo: DeviceInfo | null;
    selectedPortName: string;
    setSelectedPortName: (portName: string) => void;
    previousGSenderPort: string | null;
    availableGSenderPorts: { port: string; manufacturer?: string }[];
    gSenderConnected: boolean;
    gSenderPort: string;
    connect: (portNameOverride?: string) => Promise<void>;
    disconnect: (reconnectGSender?: boolean) => Promise<void>;
    refreshStats: () => Promise<void>;
    detectChipInfo: () => Promise<DeviceInfo | null>;
    hardReset: () => Promise<void>;
    clearError: () => void;
}

const FluidNCContext = createContext<FluidNCContextValue | null>(null);

export const useFluidNC = (): FluidNCContextValue => {
    const ctx = useContext(FluidNCContext);
    if (!ctx) {
        throw new Error('useFluidNC must be used within a FluidNCProvider');
    }
    return ctx;
};

export const FluidNCProvider: React.FC<{ children: React.ReactNode }> = ({
    children,
}) => {
    const gSenderConnected = useTypedSelector(
        (state) => state.connection.isConnected,
    );
    const gSenderPort = useTypedSelector((state) => state.connection.port);
    const gSenderPorts = useTypedSelector((state) => state.connection.ports);
    const gSenderUnrecognizedPorts = useTypedSelector(
        (state) => state.connection.unrecognizedPorts,
    );

    const availableGSenderPorts = React.useMemo(() => {
        const combined = [
            ...(gSenderPorts || []),
            ...(gSenderUnrecognizedPorts || []),
        ];
        const seen = new Set<string>();
        return combined.filter((p) => {
            if (!p?.port || seen.has(p.port)) return false;
            seen.add(p.port);
            return true;
        });
    }, [gSenderPorts, gSenderUnrecognizedPorts]);

    const [serialPort, setSerialPort] = useState<SerialPort | null>(null);
    const [controllerService, setControllerService] =
        useState<ControllerService | null>(null);
    const [status, setStatus] = useState<ControllerStatus>(
        ControllerStatus.DISCONNECTED,
    );
    const [isConnecting, setIsConnecting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [version, setVersion] = useState<string | null>(null);
    const [build, setBuild] = useState<string | null>(null);
    const [hasWiFi, setHasWiFi] = useState(false);
    const [hasErrors, setHasErrors] = useState(false);
    const [startupLines, setStartupLines] = useState<string[]>([]);
    const [stats, setStats] = useState<Stats | null>(null);
    const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null);
    const [selectedPortName, setSelectedPortName] = useState<string>('');
    const [previousGSenderPort, setPreviousGSenderPort] = useState<
        string | null
    >(null);

    // Electron WebSerial port picker modal state
    const [pickerPorts, setPickerPorts] = useState<ElectronSerialPortItem[]>(
        [],
    );
    const [pickerOpen, setPickerOpen] = useState(false);

    const controllerServiceRef = useRef<ControllerService | null>(null);
    const serialPortRef = useRef<SerialPort | null>(null);

    useEffect(() => {
        controller.listPorts();
    }, []);

    useEffect(() => {
        if (!selectedPortName && gSenderPort) {
            setSelectedPortName(gSenderPort);
        } else if (!selectedPortName && availableGSenderPorts.length > 0) {
            setSelectedPortName(availableGSenderPorts[0].port);
        }
    }, [gSenderPort, availableGSenderPorts, selectedPortName]);

    // Listen for Electron's select-serial-port event
    useEffect(() => {
        if (!isElectron() || !window.ipcRenderer) {
            return;
        }
        const handleSelectPort = (
            _event: unknown,
            ports: ElectronSerialPortItem[],
        ) => {
            setPickerPorts(ports || []);
            setPickerOpen(true);
        };
        window.ipcRenderer.on('fluidnc:select-serial-port', handleSelectPort);
        return () => {
            window.ipcRenderer.removeListener(
                'fluidnc:select-serial-port',
                handleSelectPort,
            );
        };
    }, []);

    const handlePickPort = (portId: string) => {
        setPickerOpen(false);
        setPickerPorts([]);
        if (isElectron() && window.ipcRenderer) {
            window.ipcRenderer.send('fluidnc:serial-port-selected', portId);
        }
    };

    const resetSessionState = useCallback(() => {
        controllerServiceRef.current = null;
        serialPortRef.current = null;
        setControllerService(null);
        setSerialPort(null);
        setStatus(ControllerStatus.DISCONNECTED);
        setVersion(null);
        setBuild(null);
        setHasWiFi(false);
        setHasErrors(false);
        setStartupLines([]);
        setStats(null);
        setDeviceInfo(null);
    }, []);

    const disconnect = useCallback(
        async (reconnectGSender = false) => {
            const svc = controllerServiceRef.current;
            const sp = serialPortRef.current;
            try {
                if (svc) {
                    await svc.disconnect();
                } else if (sp && sp.isOpen()) {
                    await sp.close();
                }
            } catch (err) {
                console.warn('Error closing FluidNC serial port:', err);
            } finally {
                resetSessionState();
            }

            if (reconnectGSender && previousGSenderPort) {
                const portToReconnect = previousGSenderPort;
                setPreviousGSenderPort(null);
                setTimeout(() => {
                    controller.openPort(
                        portToReconnect,
                        { baudrate: 115200 },
                        (err: unknown) => {
                            if (err) {
                                toast.error(
                                    `Could not reconnect gSender to ${portToReconnect}`,
                                    { position: 'bottom-right' },
                                );
                            } else {
                                toast.success(
                                    `Reconnected gSender to ${portToReconnect}`,
                                    { position: 'bottom-right' },
                                );
                            }
                        },
                    );
                }, 400);
            }
        },
        [previousGSenderPort, resetSessionState],
    );

    const connect = useCallback(
        async (portNameOverride?: string) => {
            if (!('serial' in navigator)) {
                setError(
                    'WebSerial API is not available in this environment. Use the gSender desktop app or a Chromium-based browser.',
                );
                return;
            }

            setError(null);
            setIsConnecting(true);

            try {
                // Close existing FluidNC connection if open
                if (controllerServiceRef.current) {
                    await disconnect(false);
                }

                // If gSender is holding the serial port, release it first so Windows allows WebSerial to open it
                if (gSenderConnected && gSenderPort) {
                    setPreviousGSenderPort(gSenderPort);
                    toast.info(
                        `Temporarily disconnecting gSender from ${gSenderPort} for FluidNC access...`,
                        { position: 'bottom-right' },
                    );
                    await new Promise<void>((resolve) => {
                        controller.closePort(gSenderPort, () => resolve());
                    });
                    // Give Windows OS driver time to release the COM handle
                    await new Promise((r) => setTimeout(r, 600));
                }

                const targetPort =
                    portNameOverride !== undefined
                        ? portNameOverride
                        : selectedPortName;

                if (isElectron() && window.ipcRenderer) {
                    await window.ipcRenderer.invoke(
                        'fluidnc:set-preferred-serial-port',
                        targetPort || null,
                    );
                }

                const nativePort = await (
                    navigator as unknown as {
                        serial: {
                            requestPort: () => Promise<NativeSerialPort>;
                        };
                    }
                ).serial.requestPort();

                const sp = new SerialPort(nativePort);
                sp.on(SerialPortEvent.DISCONNECTED, () => {
                    resetSessionState();
                });

                const svc = new ControllerService(sp);
                svc.addListener((newStatus) => {
                    setStatus(newStatus);
                    if (
                        newStatus === ControllerStatus.DISCONNECTED ||
                        newStatus === ControllerStatus.CONNECTION_LOST
                    ) {
                        setIsConnecting(false);
                    }
                });

                controllerServiceRef.current = svc;
                serialPortRef.current = sp;
                setSerialPort(sp);
                setControllerService(svc);

                try {
                    const resultStatus = await svc.connect();
                    setStatus(resultStatus);
                    setVersion(svc.version || null);
                    setBuild(svc.build || null);
                    setHasWiFi(Boolean(svc.hasWiFi));
                    setHasErrors(Boolean(svc.hasErrors));
                    setStartupLines(svc.startupLines || []);
                    setStats(svc.stats || null);
                    toast.success('Connected to FluidNC controller', {
                        position: 'bottom-right',
                    });
                } catch (initErr) {
                    // Even if FluidNC firmware isn't responding yet (e.g. blank ESP32 to flash),
                    // keep the serialPort handle available so the user can still flash firmware!
                    console.warn(
                        'FluidNC controller handshake failed (device may need flashing):',
                        initErr,
                    );
                    setStatus(ControllerStatus.UNKNOWN_DEVICE);
                    setError(
                        'Port opened, but FluidNC did not respond. If this is a new/blank ESP32, you can still flash FluidNC from the Firmware & Updates tab.',
                    );
                }
            } catch (err: unknown) {
                const msg =
                    err instanceof Error ? err.message : String(err || '');
                if (
                    msg.toLowerCase().includes('no port selected') ||
                    msg.toLowerCase().includes('cancelled')
                ) {
                    // User cancelled picker
                    setError(null);
                } else {
                    setError(
                        msg ||
                            'Failed to open serial port. Make sure no other program is using the COM port.',
                    );
                }
                resetSessionState();
            } finally {
                setIsConnecting(false);
            }
        },
        [
            disconnect,
            gSenderConnected,
            gSenderPort,
            resetSessionState,
            selectedPortName,
        ],
    );

    const refreshStats = useCallback(async () => {
        const svc = controllerServiceRef.current;
        if (!svc) return;
        const latest = await svc.getStats();
        setStats(latest || null);
        setVersion(svc.version || null);
        setBuild(svc.build || null);
        setHasWiFi(Boolean(svc.hasWiFi));
        setHasErrors(Boolean(svc.hasErrors));
        setStartupLines(svc.startupLines || []);
    }, []);

    const detectChipInfo = useCallback(async (): Promise<DeviceInfo | null> => {
        const sp = serialPortRef.current;
        if (!sp) return null;
        try {
            const info = await sp.getInfo();
            setDeviceInfo(info);
            return info;
        } catch (err) {
            console.error('Failed to read ESP32 chip info:', err);
            toast.error('Could not read ESP32 chip info from controller', {
                position: 'bottom-right',
            });
            return null;
        }
    }, []);

    const hardReset = useCallback(async () => {
        const svc = controllerServiceRef.current;
        if (!svc) return;
        try {
            await svc.hardReset();
            await refreshStats();
            toast.success('Controller restarted', {
                position: 'bottom-right',
            });
        } catch (err) {
            toast.error('Failed to restart controller', {
                position: 'bottom-right',
            });
        }
    }, [refreshStats]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (controllerServiceRef.current) {
                controllerServiceRef.current.disconnect(false).catch(() => {});
            } else if (serialPortRef.current?.isOpen()) {
                serialPortRef.current.close().catch(() => {});
            }
        };
    }, []);

    return (
        <FluidNCContext.Provider
            value={{
                serialPort,
                controllerService,
                status,
                isConnecting,
                error,
                version,
                build,
                hasWiFi,
                hasErrors,
                startupLines,
                stats,
                deviceInfo,
                selectedPortName,
                setSelectedPortName,
                previousGSenderPort,
                availableGSenderPorts,
                gSenderConnected,
                gSenderPort,
                connect,
                disconnect,
                refreshStats,
                detectChipInfo,
                hardReset,
                clearError: () => setError(null),
            }}
        >
            {children}

            <Dialog
                open={pickerOpen}
                onOpenChange={(open) => {
                    if (!open) {
                        handlePickPort('');
                    }
                }}
            >
                <DialogContent className="bg-white dark:bg-dark dark:text-white max-w-md">
                    <DialogHeader>
                        <DialogTitle>Select FluidNC Serial Port</DialogTitle>
                    </DialogHeader>
                    <div className="flex flex-col gap-2 py-2 max-h-72 overflow-y-auto">
                        {pickerPorts.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                No serial ports detected. Check your USB cable
                                and try again.
                            </p>
                        ) : (
                            pickerPorts.map((p) => (
                                <button
                                    key={p.portId}
                                    type="button"
                                    onClick={() => handlePickPort(p.portId)}
                                    className="flex flex-col items-start p-3 rounded-md border border-gray-200 dark:border-gray-700 hover:border-robin-500 hover:bg-robin-50 dark:hover:bg-dark-lighter transition text-left"
                                >
                                    <span className="font-semibold text-sm">
                                        {p.portName}
                                    </span>
                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                        {p.displayName}
                                        {p.vendorId && p.productId
                                            ? ` (VID:${p.vendorId} PID:${p.productId})`
                                            : ''}
                                    </span>
                                </button>
                            ))
                        )}
                    </div>
                    <div className="flex justify-end">
                        <Button
                            variant="secondary"
                            onClick={() => handlePickPort('')}
                        >
                            Cancel
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </FluidNCContext.Provider>
    );
};
