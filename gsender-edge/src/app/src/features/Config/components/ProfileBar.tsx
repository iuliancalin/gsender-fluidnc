import { useAppTranslation } from 'app/i18n';
import type { EEPROM, EEPROMSettings } from 'app/definitions/firmware';
import { ActionButton } from 'app/features/Config/components/ActionButton.tsx';
import { FlashDialog } from 'app/features/Config/components/FlashDialog.tsx';
import { MachineProfileSelector } from 'app/features/Config/components/MachineProfileSelector.tsx';
import { RestoreDefaultDialog } from 'app/features/Config/components/RestoreDefaultDialog.tsx';
import { importFirmwareSettings } from 'app/features/Config/utils/EEPROM.ts';
import {
    exportFirmwareSettings,
    updateAllSettings,
} from 'app/features/Config/utils/Settings';
import { useSettings } from 'app/features/Config/utils/SettingsContext.tsx';
import controller from 'app/lib/controller.ts';
import { toast } from 'app/lib/toaster';
import type { RootState } from 'app/store/redux';
import cn from 'classnames';
import cx from 'classnames';
import { useRef, useState } from 'react';
import {
    PiDownloadSimpleBold,
    PiLightning,
    PiUploadSimpleBold,
} from 'react-icons/pi';
import { useSelector } from 'react-redux';

interface ProfileBarProps {
    onOpenFluidNCFlash?: () => void;
}

export function ProfileBar({ onOpenFluidNCFlash }: ProfileBarProps = {}) {
    const { t } = useAppTranslation();
    const {
        settingsAreDirty,
        setSettingsAreDirty,
        EEPROM,
        settingsValues,
        machineProfile,
    } = useSettings();
    const rawEEPROM = useSelector(
        (state: RootState) => state.controller.settings.settings,
    );
    const inputRef = useRef(null);
    const [flashOpen, setFlashOpen] = useState(false);

    const connected = useSelector(
        (state: RootState) => state.connection.isConnected,
    );

    const isFluidNC = Boolean(
        machineProfile?.isFluidNC ||
            machineProfile?.name === 'FluidNC' ||
            machineProfile?.company === 'FluidNC',
    );

    const canRestoreDefaults =
        machineProfile.company === 'Sienci Labs' ||
        !!machineProfile.grblHALeepromSettings ||
        !!machineProfile.eepromSettings;

    function updateSettingsHandler() {
        updateAllSettings(settingsValues, EEPROM);
        setSettingsAreDirty(false);
    }

    function toggleFlash() {
        if (isFluidNC && onOpenFluidNCFlash) {
            onOpenFluidNCFlash();
            return;
        }
        setFlashOpen(!flashOpen);
    }

    function importEEPROMSettings(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files[0];
        try {
            importFirmwareSettings(file, (e) => {
                try {
                    const uploadedSettings: EEPROMSettings = JSON.parse(
                        e.target.result as string,
                    );

                    // check that every property is of EEPROM type
                    Object.keys(uploadedSettings).forEach((key) => {
                        if (key[0] !== '$' || isNaN(Number(key.substring(1)))) {
                            throw new Error(
                                'Invalid firmware settings file format',
                            );
                        }
                    });

                    const code = [];
                    let formattedSettings: EEPROMSettings = {};

                    if (machineProfile.orderedSettings) {
                        // get the ordered settings in first
                        machineProfile.orderedSettings.forEach(
                            (_value, key) => {
                                if (uploadedSettings[key as EEPROM]) {
                                    formattedSettings[key as EEPROM] =
                                        uploadedSettings[key as EEPROM];
                                }
                            },
                        );
                        // then get the rest
                        for (const [key, value] of Object.entries(
                            uploadedSettings,
                        )) {
                            if (!formattedSettings[key as EEPROM]) {
                                formattedSettings[key as EEPROM] = value;
                            }
                        }
                    } else {
                        formattedSettings = uploadedSettings;
                    }

                    for (const [key, value] of Object.entries(
                        formattedSettings,
                    )) {
                        code.push(`${key}=${value}`);
                    }
                    code.push('$$');

                    controller.command('gcode', code);
                    toast.success(t('config:profileBar.eepromImported'), {
                        position: 'bottom-right',
                    });
                } catch (error) {
                    console.error('Import error:', error);
                    toast.error(t('config:profileBar.importFailed'), {
                        position: 'bottom-right',
                    });
                }
            });
        } catch (e) {
            toast.error(t('config:profileBar.importUnable'), {
                position: 'bottom-right',
            });
        }
    }

    return (
        <div className="fixed flex px-4 max-xl:px-2 bg-white z-50 flex-row items-center max-w-5xl justify-center bottom-6 max-xl:bottom-4 right-14 max-xl:right-4 h-16 max-sm:right-2 max-sm:border-0 rounded-xl shadow-md border border-gray-200 dark:border-outline dark:bg-surface-raised">
            <FlashDialog show={flashOpen} toggleShow={toggleFlash} />
            <div className="flex flex-row items-center border border-gray-200 dark:border-outline h-12 rounded-lg overflow-hidden justify-between bg-white dark:bg-surface-raised">
                <div className="w-1/4 min-w-64 mx-auto px-2 max-sm:hidden">
                    <MachineProfileSelector />
                </div>

                <div className="grid grid-cols-4 h-full max-w-lg font-medium divide-x divide-gray-200 dark:divide-outline max-sm:divide-x-0 max-sm:hidden">
                    <RestoreDefaultDialog
                        canRestoreDefaults={canRestoreDefaults}
                    />
                    <ActionButton
                        icon={<PiLightning />}
                        label={t('config:profileBar.flash')}
                        onClick={toggleFlash}
                    />
                    <ActionButton
                        icon={<PiDownloadSimpleBold />}
                        label={t('config:profileBar.import')}
                        onClick={() => {
                            inputRef.current.click();
                            inputRef.current.value = null;
                        }}
                        disabled={!connected}
                        testId="firmware-settings-import-button"
                    />
                    <ActionButton
                        icon={<PiUploadSimpleBold />}
                        label={t('config:profileBar.export')}
                        onClick={() => exportFirmwareSettings(rawEEPROM)}
                        disabled={!connected}
                        testId="firmware-settings-export-button"
                    />
                </div>
            </div>
            <div
                className={cn(
                    'relative ml-3 h-12 flex items-center rounded-lg',
                    { 'ring-2 ring-green-500/60': settingsAreDirty },
                )}
            >
                <button
                    className={cn(
                        'h-12 px-5 text-sm font-semibold rounded-lg whitespace-nowrap transition-colors border',
                        {
                            'bg-gray-100 text-gray-400 border-gray-200 dark:bg-surface-elevated dark:text-content-secondary dark:border-outline cursor-not-allowed':
                                !settingsAreDirty,
                            'bg-green-600 hover:bg-green-700 text-white border-green-600 cursor-pointer shadow-sm':
                                settingsAreDirty,
                        },
                    )}
                    disabled={!settingsAreDirty}
                    onClick={updateSettingsHandler}
                >
                    <span className="max-xl:hidden">
                        {t('config:profileBar.applySettings')}
                    </span>
                    <span className="hidden max-xl:inline">
                        {t('config:profileBar.apply')}
                    </span>
                </button>
                {settingsAreDirty && (
                    <span className="w-4 h-4 animate-ping absolute -top-2 -left-2 bg-blue-400 rounded-xl"></span>
                )}
                <input
                    type="file"
                    className="hidden"
                    multiple={false}
                    accept=".txt,.json"
                    onChange={importEEPROMSettings}
                    ref={inputRef}
                />
            </div>
        </div>
    );
}
