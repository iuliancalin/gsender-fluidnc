import React, { useEffect, useRef, useState } from 'react';
import { Send, Trash2, RotateCw, Terminal as TerminalIcon } from 'lucide-react';
import { Button } from 'app/components/Button';
import { Input } from 'app/components/shadcn/Input';
import { useFluidNC } from '../FluidNCContext';
import { ControllerStatus } from '../core/services/controllerservice/ControllerService';

export const TerminalPanel: React.FC = () => {
    const { serialPort, status, hardReset } = useFluidNC();
    const isConnected = status === ControllerStatus.CONNECTED;

    const [output, setOutput] = useState<string>('');
    const [inputValue, setInputValue] = useState<string>('');
    const [history, setHistory] = useState<string[]>([]);
    const [historyIdx, setHistoryIdx] = useState<number>(-1);
    const outputRef = useRef<HTMLPreElement>(null);

    useEffect(() => {
        if (!serialPort) {
            return;
        }
        const decoder = new TextDecoder();
        const initial = serialPort
            .getSavedData()
            .map((buf) => decoder.decode(buf))
            .join('');
        if (initial) {
            setOutput(initial);
        }

        const unsubReader = serialPort.addReader((buf) => {
            const text = decoder.decode(buf);
            setOutput((prev) => (prev + text).slice(-50000));
        });
        const unsubEcho = serialPort.addEchoReader((buf) => {
            const text = decoder.decode(buf);
            setOutput((prev) => (prev + text).slice(-50000));
        });

        return () => {
            unsubReader();
            unsubEcho();
        };
    }, [serialPort]);

    useEffect(() => {
        if (outputRef.current) {
            outputRef.current.scrollTop = outputRef.current.scrollHeight;
        }
    }, [output]);

    const sendCommand = async (cmd: string) => {
        if (!serialPort || !serialPort.isOpen()) return;
        const trimmed = cmd.trim();
        if (!trimmed) return;
        setHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
        setHistoryIdx(-1);
        setOutput((prev) => (prev + `> ${trimmed}\n`).slice(-50000));
        await serialPort.writeln(trimmed);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!inputValue.trim()) return;
        const cmd = inputValue;
        setInputValue('');
        await sendCommand(cmd);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowUp' && history.length > 0) {
            e.preventDefault();
            const nextIdx = Math.min(historyIdx + 1, history.length - 1);
            setHistoryIdx(nextIdx);
            setInputValue(history[nextIdx]);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (historyIdx <= 0) {
                setHistoryIdx(-1);
                setInputValue('');
            } else {
                const nextIdx = historyIdx - 1;
                setHistoryIdx(nextIdx);
                setInputValue(history[nextIdx]);
            }
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker">
                <div className="flex items-center gap-2">
                    <TerminalIcon className="w-5 h-5 text-robin-500" />
                    <span className="text-sm font-semibold dark:text-white">
                        FluidNC Serial Terminal
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        variant="secondary"
                        size="sm"
                        disabled={!isConnected}
                        onClick={() => sendCommand('$I')}
                    >
                        $I (Build)
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        disabled={!isConnected}
                        onClick={() => sendCommand('$SS')}
                    >
                        $SS (Startup)
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        disabled={!isConnected}
                        onClick={() => sendCommand('$LocalFS/List')}
                    >
                        List Files
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        disabled={!isConnected}
                        onClick={() => hardReset()}
                        icon={<RotateCw className="w-3.5 h-3.5" />}
                    >
                        Restart
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setOutput('')}
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                    >
                        Clear
                    </Button>
                </div>
            </div>

            <pre
                ref={outputRef}
                className="w-full h-[380px] p-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-dark-darker text-gray-100 font-mono text-xs overflow-y-auto whitespace-pre-wrap"
            >
                {output ||
                    (isConnected
                        ? 'Connected. Type a FluidNC command below (e.g. $I, $SS, $$, ?)...'
                        : 'Connect to your FluidNC controller to open the live serial terminal.')}
            </pre>

            <form onSubmit={handleSubmit} className="flex gap-2">
                <Input
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={!isConnected}
                    placeholder="Enter FluidNC command (e.g. $I, $Config/Filename, $Sta/SSID=...)"
                    className="font-mono text-sm bg-white dark:bg-dark-darker dark:text-white"
                />
                <Button
                    type="submit"
                    variant="primary"
                    disabled={!isConnected || !inputValue.trim()}
                    icon={<Send className="w-4 h-4" />}
                >
                    Send
                </Button>
            </form>
        </div>
    );
};
