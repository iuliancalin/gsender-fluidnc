import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Buffer } from 'buffer';
import {
    Download,
    Upload,
    Trash2,
    RefreshCw,
    FileCode2,
    FileText,
    HardDrive,
} from 'lucide-react';
import { Button } from 'app/components/Button';
import { Progress } from 'app/components/shadcn/Progress';
import { toast } from 'app/lib/toaster';
import { useFluidNC } from '../FluidNCContext';
import { ControllerStatus } from '../core/services/controllerservice/ControllerService';
import {
    ControllerFile,
    DeleteFileCommand,
    ListFilesCommand,
} from '../core/services/controllerservice';

interface FileBrowserPanelProps {
    onEditYaml: (filename: string) => void;
}

export const FileBrowserPanel: React.FC<FileBrowserPanelProps> = ({
    onEditYaml,
}) => {
    const { controllerService, status } = useFluidNC();
    const isConnected = status === ControllerStatus.CONNECTED;

    const [files, setFiles] = useState<ControllerFile[]>([]);
    const [loading, setLoading] = useState(false);
    const [busyLabel, setBusyLabel] = useState<string | null>(null);
    const [progress, setProgress] = useState<number>(0);

    const uploadInputRef = useRef<HTMLInputElement>(null);

    const refreshFiles = useCallback(async () => {
        if (!controllerService || !isConnected) return;
        setLoading(true);
        try {
            const cmd = await controllerService.send(
                new ListFilesCommand(),
                5000,
            );
            setFiles(cmd.result() || []);
        } catch (err) {
            console.error('Failed to list controller files:', err);
            toast.error('Failed to list files on FluidNC controller', {
                position: 'bottom-right',
            });
        } finally {
            setLoading(false);
        }
    }, [controllerService, isConnected]);

    useEffect(() => {
        if (isConnected) {
            refreshFiles();
        } else {
            setFiles([]);
        }
    }, [isConnected, refreshFiles]);

    const handleDownload = async (file: ControllerFile) => {
        if (!controllerService || !isConnected) return;
        setBusyLabel(`Downloading ${file.name}...`);
        setProgress(40);
        try {
            const data = await controllerService.downloadFile(file.name);
            setProgress(100);
            const blob = new Blob([data]);
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = file.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (err) {
            toast.error(`Failed to download ${file.name}`, {
                position: 'bottom-right',
            });
        } finally {
            setBusyLabel(null);
            setProgress(0);
        }
    };

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !controllerService || !isConnected) return;
        setBusyLabel(`Uploading ${file.name}...`);
        setProgress(40);
        try {
            const buf = await file.arrayBuffer();
            await controllerService.uploadFile(
                file.name,
                Buffer.from(new Uint8Array(buf)),
            );
            setProgress(100);
            toast.success(`Uploaded ${file.name}`, {
                position: 'bottom-right',
            });
            await refreshFiles();
        } catch (err) {
            toast.error(`Failed to upload ${file.name}`, {
                position: 'bottom-right',
            });
        } finally {
            setBusyLabel(null);
            setProgress(0);
            e.target.value = '';
        }
    };

    const handleDelete = async (file: ControllerFile) => {
        if (!controllerService || !isConnected) return;
        if (!window.confirm(`Delete "${file.name}" from FluidNC flash?`)) {
            return;
        }
        try {
            await controllerService.send(
                new DeleteFileCommand(file.name),
                5000,
            );
            toast.success(`Deleted ${file.name}`, {
                position: 'bottom-right',
            });
            await refreshFiles();
        } catch (err) {
            toast.error(`Failed to delete ${file.name}`, {
                position: 'bottom-right',
            });
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker">
                <div className="flex items-center gap-2">
                    <HardDrive className="w-5 h-5 text-robin-500" />
                    <span className="text-sm font-semibold dark:text-white">
                        Controller Local Flash Files
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                        ({files.length} files)
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        ref={uploadInputRef}
                        type="file"
                        className="hidden"
                        onChange={handleUpload}
                    />
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={refreshFiles}
                        disabled={!isConnected || loading || Boolean(busyLabel)}
                        icon={<RefreshCw className="w-4 h-4" />}
                    >
                        Refresh
                    </Button>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={() => uploadInputRef.current?.click()}
                        disabled={!isConnected || Boolean(busyLabel)}
                        icon={<Upload className="w-4 h-4" />}
                    >
                        Upload File
                    </Button>
                </div>
            </div>

            {busyLabel && (
                <div className="flex flex-col gap-1 p-3 rounded-lg border border-robin-200 dark:border-robin-800 bg-robin-50 dark:bg-dark-darker">
                    <div className="flex justify-between text-xs font-medium text-robin-700 dark:text-robin-300">
                        <span>{busyLabel}</span>
                        <span>{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-2" />
                </div>
            )}

            <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-dark">
                {!isConnected ? (
                    <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                        Connect to your FluidNC controller to browse, upload, or
                        download flash files offline.
                    </div>
                ) : files.length === 0 ? (
                    <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                        {loading ? 'Loading files...' : 'No files found on controller.'}
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 dark:bg-dark-darker border-b border-gray-200 dark:border-gray-700 text-left text-xs uppercase text-gray-500 dark:text-gray-400">
                            <tr>
                                <th className="px-4 py-2.5">Name</th>
                                <th className="px-4 py-2.5 w-28">Size</th>
                                <th className="px-4 py-2.5 text-right w-56">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {files.map((file) => {
                                const isYaml =
                                    file.name.toLowerCase().endsWith('.yaml') ||
                                    file.name.toLowerCase().endsWith('.yml');
                                return (
                                    <tr
                                        key={file.id || file.name}
                                        className="hover:bg-gray-50 dark:hover:bg-dark-darker/60"
                                    >
                                        <td className="px-4 py-2.5 font-mono text-xs dark:text-gray-100 flex items-center gap-2">
                                            {isYaml ? (
                                                <FileCode2 className="w-4 h-4 text-robin-500 shrink-0" />
                                            ) : (
                                                <FileText className="w-4 h-4 text-gray-400 shrink-0" />
                                            )}
                                            {file.name}
                                        </td>
                                        <td className="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                                            {file.size} B
                                        </td>
                                        <td className="px-4 py-2.5 text-right">
                                            <div className="inline-flex items-center gap-1.5">
                                                {isYaml && (
                                                    <Button
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() =>
                                                            onEditYaml(
                                                                file.name,
                                                            )
                                                        }
                                                    >
                                                        Edit YAML
                                                    </Button>
                                                )}
                                                <Button
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() =>
                                                        handleDownload(file)
                                                    }
                                                    disabled={Boolean(
                                                        busyLabel,
                                                    )}
                                                    icon={
                                                        <Download className="w-3.5 h-3.5" />
                                                    }
                                                />
                                                <Button
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() =>
                                                        handleDelete(file)
                                                    }
                                                    disabled={Boolean(
                                                        busyLabel,
                                                    )}
                                                    icon={
                                                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                                    }
                                                />
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
};
