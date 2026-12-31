import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Buffer } from 'buffer';
import jsYaml from 'js-yaml';
import isElectron from 'is-electron';
import {
    CheckCircle2,
    AlertTriangle,
    Download,
    Save,
    RotateCw,
    RefreshCw,
    FileCode2,
    FolderOpen,
    Star,
    SlidersHorizontal,
    Code2,
    ChevronDown,
    ChevronRight,
    UploadCloud,
} from 'lucide-react';
import cn from 'classnames';
import { Button } from 'app/components/Button';
import { Input } from 'app/components/shadcn/Input';
import { Switch } from 'app/components/shadcn/Switch';
import { Progress } from 'app/components/shadcn/Progress';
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
    ControllerFile,
    GetConfigFilenameCommand,
    ListFilesCommand,
    SetConfigFilenameCommand,
} from '../core/services/controllerservice';
import { fileDataToConfig } from '../core/utils/utils';

interface YamlConfigPanelProps {
    initialFilename?: string | null;
    onClearInitialFilename?: () => void;
    initialLocalYaml?: { name: string; path?: string; content: string } | null;
    onClearInitialLocalYaml?: () => void;
}

type YamlObject = Record<string, unknown>;

function formatLabel(key: string): string {
    return key
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
}

function setNestedValue(
    obj: YamlObject,
    path: string[],
    value: unknown,
): YamlObject {
    const clone: YamlObject = { ...obj };
    let cursor: YamlObject = clone;
    for (let i = 0; i < path.length - 1; i++) {
        const k = path[i];
        const next = cursor[k];
        cursor[k] =
            next && typeof next === 'object' && !Array.isArray(next)
                ? { ...(next as YamlObject) }
                : {};
        cursor = cursor[k] as YamlObject;
    }
    cursor[path[path.length - 1]] = value;
    return clone;
}

interface VisualSectionProps {
    title: string;
    data: YamlObject;
    pathPrefix: string[];
    onUpdate: (path: string[], value: unknown) => void;
    defaultOpen?: boolean;
    depth?: number;
}

const VisualSection: React.FC<VisualSectionProps> = ({
    title,
    data,
    pathPrefix,
    onUpdate,
    defaultOpen = false,
    depth = 0,
}) => {
    const [open, setOpen] = useState(defaultOpen);

    const entries = Object.entries(data || {});
    const scalars = entries.filter(
        ([, v]) => v === null || typeof v !== 'object' || Array.isArray(v),
    );
    const nested = entries.filter(
        ([, v]) => v !== null && typeof v === 'object' && !Array.isArray(v),
    );

    return (
        <div
            className={cn(
                'rounded-lg border overflow-hidden',
                depth === 0
                    ? 'border-gray-200 dark:border-gray-700 bg-white dark:bg-dark'
                    : 'border-gray-200/80 dark:border-gray-700/80 bg-gray-50/60 dark:bg-dark-darker/60',
            )}
        >
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="w-full flex items-center justify-between px-4 py-2.5 text-left bg-gray-50 dark:bg-dark-darker hover:bg-gray-100 dark:hover:bg-dark-lighter/60 transition-colors"
            >
                <div className="flex items-center gap-2">
                    {open ? (
                        <ChevronDown className="w-4 h-4 text-robin-500" />
                    ) : (
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                    )}
                    <span className="text-sm font-semibold dark:text-white">
                        {formatLabel(title)}
                    </span>
                </div>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                    {entries.length} {entries.length === 1 ? 'field' : 'fields'}
                </span>
            </button>

            {open && (
                <div className="p-4 flex flex-col gap-4 border-t border-gray-100 dark:border-gray-800">
                    {scalars.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            {scalars.map(([key, val]) => {
                                const fieldPath = [...pathPrefix, key];
                                if (typeof val === 'boolean') {
                                    return (
                                        <label
                                            key={key}
                                            className="flex items-center justify-between gap-3 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-darker cursor-pointer"
                                        >
                                            <span className="text-xs font-medium text-gray-700 dark:text-gray-200">
                                                {formatLabel(key)}
                                            </span>
                                            <Switch
                                                checked={val}
                                                onCheckedChange={(checked) =>
                                                    onUpdate(fieldPath, checked)
                                                }
                                            />
                                        </label>
                                    );
                                }

                                if (typeof val === 'number') {
                                    return (
                                        <div
                                            key={key}
                                            className="flex flex-col gap-1"
                                        >
                                            <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                                {formatLabel(key)}
                                            </label>
                                            <Input
                                                type="number"
                                                step="any"
                                                value={String(val)}
                                                onChange={(e) => {
                                                    const num = Number(
                                                        e.target.value,
                                                    );
                                                    onUpdate(
                                                        fieldPath,
                                                        Number.isNaN(num)
                                                            ? e.target.value
                                                            : num,
                                                    );
                                                }}
                                                className="h-9 text-xs font-mono bg-white dark:bg-dark-darker dark:text-white"
                                            />
                                        </div>
                                    );
                                }

                                return (
                                    <div
                                        key={key}
                                        className="flex flex-col gap-1"
                                    >
                                        <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                            {formatLabel(key)}
                                        </label>
                                        <Input
                                            type="text"
                                            value={
                                                val === null ||
                                                val === undefined
                                                    ? ''
                                                    : String(val)
                                            }
                                            onChange={(e) =>
                                                onUpdate(
                                                    fieldPath,
                                                    e.target.value,
                                                )
                                            }
                                            className="h-9 text-xs font-mono bg-white dark:bg-dark-darker dark:text-white"
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {nested.length > 0 && (
                        <div className="flex flex-col gap-3">
                            {nested.map(([key, val]) => (
                                <VisualSection
                                    key={key}
                                    title={key}
                                    data={val as YamlObject}
                                    pathPrefix={[...pathPrefix, key]}
                                    onUpdate={onUpdate}
                                    defaultOpen={depth < 1 && key === 'x'}
                                    depth={depth + 1}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export const YamlConfigPanel: React.FC<YamlConfigPanelProps> = ({
    initialFilename,
    onClearInitialFilename,
    initialLocalYaml,
    onClearInitialLocalYaml,
}) => {
    const { controllerService, status, hardReset } = useFluidNC();
    const isConnected = status === ControllerStatus.CONNECTED;

    const [viewMode, setViewMode] = useState<'visual' | 'raw'>('visual');
    const [yamlFiles, setYamlFiles] = useState<ControllerFile[]>([]);
    const [activeConfigFilename, setActiveConfigFilename] =
        useState<string>('');
    const [selectedFilename, setSelectedFilename] = useState<string>('');
    const [localFilePath, setLocalFilePath] = useState<string | null>(null);
    const [yamlContent, setYamlContent] = useState<string>('');
    const [originalContent, setOriginalContent] = useState<string>('');
    const [isLoadingFiles, setIsLoadingFiles] = useState(false);
    const [isLoadingContent, setIsLoadingContent] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [transferProgress, setTransferProgress] = useState<number>(0);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const isDirty = yamlContent !== originalContent;

    // Load initial local YAML if passed from Connect screen
    useEffect(() => {
        if (initialLocalYaml) {
            setYamlContent(initialLocalYaml.content);
            setOriginalContent(initialLocalYaml.content);
            setSelectedFilename(initialLocalYaml.name);
            setLocalFilePath(initialLocalYaml.path || null);
            onClearInitialLocalYaml?.();
        }
    }, [initialLocalYaml, onClearInitialLocalYaml]);

    // Validate & parse YAML offline using js-yaml
    const validation = useMemo(() => {
        if (!yamlContent.trim()) {
            return { valid: true, error: null, parsed: null as YamlObject | null };
        }
        try {
            const parsed = fileDataToConfig(yamlContent) as unknown as YamlObject;
            return {
                valid: true,
                error: null,
                parsed:
                    parsed && typeof parsed === 'object' ? parsed : null,
            };
        } catch (err: unknown) {
            const message =
                err instanceof Error ? err.message : 'Invalid YAML syntax';
            return { valid: false, error: message, parsed: null };
        }
    }, [yamlContent]);

    const handleVisualFieldUpdate = useCallback(
        (path: string[], value: unknown) => {
            if (!validation.parsed) return;
            const updated = setNestedValue(validation.parsed, path, value);
            try {
                const dumped = jsYaml.dump(updated, {
                    lineWidth: 120,
                    noRefs: true,
                });
                setYamlContent(dumped);
            } catch (err) {
                console.error('Failed to serialize YAML:', err);
            }
        },
        [validation.parsed],
    );

    const loadFileContent = useCallback(
        async (filename: string) => {
            if (!controllerService || !isConnected || !filename) return;
            setIsLoadingContent(true);
            setTransferProgress(35);
            try {
                const data = await controllerService.downloadFile(filename);
                setTransferProgress(100);
                const text = new TextDecoder().decode(data);
                setYamlContent(text);
                setOriginalContent(text);
                setSelectedFilename(filename);
                setLocalFilePath(null);
            } catch (err) {
                console.error('Failed to read YAML file:', err);
                toast.error(`Failed to read ${filename} from controller`, {
                    position: 'bottom-right',
                });
            } finally {
                setIsLoadingContent(false);
                setTransferProgress(0);
            }
        },
        [controllerService, isConnected],
    );

    const refreshYamlFiles = useCallback(async () => {
        if (!controllerService || !isConnected) return;
        setIsLoadingFiles(true);
        try {
            const [listCmd, activeCmd] = await Promise.all([
                controllerService.send(new ListFilesCommand(), 5000),
                controllerService.send(new GetConfigFilenameCommand(), 5000),
            ]);
            const allFiles = listCmd.result() || [];
            const yamls = allFiles.filter(
                (f) =>
                    f.name.toLowerCase().endsWith('.yaml') ||
                    f.name.toLowerCase().endsWith('.yml'),
            );
            const activeName = activeCmd.result() || 'config.yaml';
            setYamlFiles(yamls);
            setActiveConfigFilename(activeName);

            const target =
                initialFilename ||
                selectedFilename ||
                (yamls.find((f) => f.name === activeName)?.name ??
                    yamls[0]?.name ??
                    '');

            if (target && !localFilePath) {
                await loadFileContent(target);
            }
            if (initialFilename && onClearInitialFilename) {
                onClearInitialFilename();
            }
        } catch (err) {
            console.error('Failed to list YAML files:', err);
            toast.error('Could not load config files from controller', {
                position: 'bottom-right',
            });
        } finally {
            setIsLoadingFiles(false);
        }
    }, [
        controllerService,
        initialFilename,
        isConnected,
        loadFileContent,
        localFilePath,
        onClearInitialFilename,
        selectedFilename,
    ]);

    useEffect(() => {
        if (isConnected) {
            refreshYamlFiles();
        }
    }, [isConnected]);

    useEffect(() => {
        if (isConnected && initialFilename) {
            loadFileContent(initialFilename);
            onClearInitialFilename?.();
        }
    }, [initialFilename, isConnected, loadFileContent, onClearInitialFilename]);

    const handleSaveToController = async (restartAfter = false) => {
        if (!controllerService || !isConnected) return;
        const targetFile = selectedFilename || activeConfigFilename || 'config.yaml';
        if (!validation.valid) {
            toast.error('Fix YAML syntax errors before saving to controller', {
                position: 'bottom-right',
            });
            return;
        }
        setIsSaving(true);
        setTransferProgress(40);
        try {
            const bytes = Buffer.from(yamlContent, 'utf-8');
            await controllerService.uploadFile(targetFile, bytes);
            setTransferProgress(100);
            setOriginalContent(yamlContent);
            toast.success(`Saved ${targetFile} to controller`, {
                position: 'bottom-right',
            });
            if (restartAfter) {
                await hardReset();
            }
        } catch (err) {
            console.error('Failed to save YAML file:', err);
            toast.error(`Failed to write ${targetFile} to controller`, {
                position: 'bottom-right',
            });
        } finally {
            setIsSaving(false);
            setTransferProgress(0);
        }
    };

    const handleSetActiveConfig = async () => {
        if (!controllerService || !isConnected || !selectedFilename) return;
        try {
            await controllerService.send(
                new SetConfigFilenameCommand(selectedFilename),
                5000,
            );
            setActiveConfigFilename(selectedFilename);
            toast.success(
                `Set ${selectedFilename} as active config (restart controller to apply)`,
                { position: 'bottom-right' },
            );
        } catch (err) {
            toast.error('Failed to set active config filename', {
                position: 'bottom-right',
            });
        }
    };

    const handleImportLocalYaml = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const nativePath = (file as File & { path?: string }).path || null;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const text = String(ev.target?.result ?? '');
            setYamlContent(text);
            setOriginalContent(text);
            setSelectedFilename(file.name);
            setLocalFilePath(nativePath);
            toast.success(`Opened ${file.name}`, { position: 'bottom-right' });
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    const handleSaveLocalYaml = () => {
        if (!yamlContent) return;
        if (!validation.valid) {
            toast.error('Fix YAML syntax errors before saving', {
                position: 'bottom-right',
            });
            return;
        }

        // In Electron, write directly back to the opened file path if available
        if (
            isElectron() &&
            localFilePath &&
            typeof (window as unknown as { writeFileSync?: (p: string, d: string, enc: string) => void }).writeFileSync === 'function'
        ) {
            try {
                (
                    window as unknown as {
                        writeFileSync: (p: string, d: string, enc: string) => void;
                    }
                ).writeFileSync(localFilePath, yamlContent, 'utf-8');
                setOriginalContent(yamlContent);
                toast.success(`Saved changes to ${localFilePath}`, {
                    position: 'bottom-right',
                });
                return;
            } catch (err) {
                console.warn('Direct file write failed, falling back to download:', err);
            }
        }

        // Fallback: download file
        const blob = new Blob([yamlContent], { type: 'text/yaml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = selectedFilename || 'config.yaml';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setOriginalContent(yamlContent);
        toast.success(`Saved ${selectedFilename || 'config.yaml'}`, {
            position: 'bottom-right',
        });
    };

    // Split root YAML into top-level scalar fields ("General") and nested sections
    const { generalScalars, topSections } = useMemo(() => {
        if (!validation.parsed) {
            return {
                generalScalars: {} as YamlObject,
                topSections: [] as [string, YamlObject][],
            };
        }
        const scalars: YamlObject = {};
        const sections: [string, YamlObject][] = [];
        for (const [k, v] of Object.entries(validation.parsed)) {
            if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
                sections.push([k, v as YamlObject]);
            } else {
                scalars[k] = v;
            }
        }
        return { generalScalars: scalars, topSections: sections };
    }, [validation.parsed]);

    return (
        <div className="flex flex-col gap-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-darker">
                <div className="flex flex-wrap items-center gap-2">
                    <FileCode2 className="w-5 h-5 text-robin-500 shrink-0" />
                    {isConnected ? (
                        <div className="w-52">
                            <Select
                                value={selectedFilename}
                                onValueChange={(val) => loadFileContent(val)}
                                disabled={isLoadingFiles || isSaving}
                            >
                                <SelectTrigger className="bg-white dark:bg-dark h-9 text-xs">
                                    <SelectValue placeholder="Select YAML file..." />
                                </SelectTrigger>
                                <SelectContent className="bg-white dark:bg-dark">
                                    {yamlFiles.map((f) => (
                                        <SelectItem key={f.name} value={f.name}>
                                            {f.name}
                                            {f.name === activeConfigFilename
                                                ? ' (Active)'
                                                : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    ) : (
                        <span className="text-sm font-semibold dark:text-white">
                            {selectedFilename || 'No YAML loaded'}
                        </span>
                    )}

                    {/* Visual / Raw mode switch */}
                    <div className="inline-flex rounded-md border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-dark ml-1">
                        <button
                            type="button"
                            onClick={() => setViewMode('visual')}
                            className={cn(
                                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors',
                                viewMode === 'visual'
                                    ? 'bg-robin-500 text-white'
                                    : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-lighter',
                            )}
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Visual Settings
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('raw')}
                            className={cn(
                                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors',
                                viewMode === 'raw'
                                    ? 'bg-robin-500 text-white'
                                    : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-lighter',
                            )}
                        >
                            <Code2 className="w-3.5 h-3.5" />
                            Raw YAML
                        </button>
                    </div>

                    {isConnected && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={refreshYamlFiles}
                            disabled={isLoadingFiles || isSaving}
                            icon={<RefreshCw className="w-3.5 h-3.5" />}
                        >
                            Reload
                        </Button>
                    )}

                    {isConnected &&
                        selectedFilename &&
                        selectedFilename !== activeConfigFilename && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={handleSetActiveConfig}
                                icon={<Star className="w-3.5 h-3.5" />}
                            >
                                Set Active
                            </Button>
                        )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".yaml,.yml"
                        className="hidden"
                        onChange={handleImportLocalYaml}
                    />
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        icon={<FolderOpen className="w-3.5 h-3.5" />}
                    >
                        Open Local
                    </Button>
                    <Button
                        variant={isConnected ? 'secondary' : 'primary'}
                        size="sm"
                        onClick={handleSaveLocalYaml}
                        disabled={!yamlContent || !validation.valid}
                        icon={
                            localFilePath ? (
                                <Save className="w-3.5 h-3.5" />
                            ) : (
                                <Download className="w-3.5 h-3.5" />
                            )
                        }
                    >
                        Save Local
                    </Button>
                    {isConnected && (
                        <>
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => handleSaveToController(false)}
                                disabled={isSaving || !validation.valid}
                                icon={<UploadCloud className="w-3.5 h-3.5" />}
                            >
                                Save to Controller
                            </Button>
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => handleSaveToController(true)}
                                disabled={isSaving || !validation.valid}
                                icon={<RotateCw className="w-3.5 h-3.5" />}
                            >
                                Save &amp; Restart
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {/* Transfer Progress */}
            {(isLoadingContent || isSaving) && (
                <div className="flex flex-col gap-1 p-3 rounded-lg border border-robin-200 dark:border-robin-800 bg-robin-50 dark:bg-dark-darker">
                    <div className="flex justify-between text-xs font-medium text-robin-700 dark:text-robin-300">
                        <span>
                            {isSaving
                                ? `Uploading ${selectedFilename} via XMODEM...`
                                : `Downloading ${selectedFilename} via XMODEM...`}
                        </span>
                        <span>{transferProgress}%</span>
                    </div>
                    <Progress value={transferProgress} className="h-2" />
                </div>
            )}

            {/* Validation Status Bar */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                    {validation.valid ? (
                        <>
                            <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                            <span className="text-green-700 dark:text-green-400 font-medium">
                                Valid FluidNC YAML
                            </span>
                            {typeof validation.parsed?.board === 'string' && (
                                <span className="text-gray-500 dark:text-gray-400">
                                    • Board: {validation.parsed.board}
                                </span>
                            )}
                            {typeof validation.parsed?.name === 'string' && (
                                <span className="text-gray-500 dark:text-gray-400">
                                    • Name: {validation.parsed.name}
                                </span>
                            )}
                        </>
                    ) : (
                        <>
                            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                            <span className="text-red-600 dark:text-red-400 font-medium">
                                YAML Syntax Error: {validation.error}
                            </span>
                        </>
                    )}
                </div>
                {isDirty && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-medium shrink-0">
                        Unsaved changes
                    </span>
                )}
            </div>

            {/* Empty State */}
            {!yamlContent.trim() ? (
                <div className="flex flex-col items-center justify-center gap-3 p-12 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50/50 dark:bg-dark-darker/50 text-center">
                    <FileCode2 className="w-10 h-10 text-robin-500" />
                    <div className="flex flex-col gap-1 max-w-md">
                        <span className="text-sm font-semibold dark:text-white">
                            No YAML configuration loaded
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                            {isConnected
                                ? 'Select a .yaml file from your FluidNC controller above, or open a local .yaml file from your PC.'
                                : 'Open a local .yaml file to view and edit all FluidNC settings offline, or connect a controller.'}
                        </span>
                    </div>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        icon={<FolderOpen className="w-4 h-4" />}
                    >
                        Open Local YAML File
                    </Button>
                </div>
            ) : viewMode === 'visual' && validation.valid && validation.parsed ? (
                <div className="flex flex-col gap-3">
                    {Object.keys(generalScalars).length > 0 && (
                        <VisualSection
                            title="General"
                            data={generalScalars}
                            pathPrefix={[]}
                            onUpdate={handleVisualFieldUpdate}
                            defaultOpen={true}
                        />
                    )}
                    {topSections.map(([sectionName, sectionObj]) => (
                        <VisualSection
                            key={sectionName}
                            title={sectionName}
                            data={sectionObj}
                            pathPrefix={[sectionName]}
                            onUpdate={handleVisualFieldUpdate}
                            defaultOpen={
                                sectionName === 'stepping' ||
                                sectionName === 'axes'
                            }
                        />
                    ))}
                </div>
            ) : (
                <div className="flex flex-col rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-dark-darker">
                    <textarea
                        value={yamlContent}
                        onChange={(e) => setYamlContent(e.target.value)}
                        spellCheck={false}
                        className="w-full min-h-[520px] p-4 font-mono text-sm leading-relaxed bg-white dark:bg-dark-darker text-gray-900 dark:text-gray-100 focus:outline-none resize-y"
                    />
                </div>
            )}
        </div>
    );
};
