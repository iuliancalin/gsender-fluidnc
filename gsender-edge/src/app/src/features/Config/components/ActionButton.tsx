import React, { type JSX } from 'react';

export interface ActionButtonProps {
    onClick?: () => void;
    icon: JSX.Element;
    label: string;
    disabled?: boolean;
    testId?: string;
}

export const ActionButton = React.forwardRef(function ActionButton(
    {
        icon,
        onClick,
        label,
        disabled = false,
        testId = undefined,
    }: ActionButtonProps,
    ref: React.ForwardedRef<HTMLButtonElement>,
): JSX.Element {
    return (
        <button
            ref={ref}
            onClick={onClick}
            disabled={disabled}
            className="inline-flex flex-col h-full w-full items-center justify-center px-4 text-gray-600 dark:text-content-primary hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-robin-600 dark:hover:text-robin-400 disabled:bg-gray-100 dark:disabled:bg-surface-elevated disabled:text-gray-400 dark:disabled:text-content-secondary disabled:cursor-not-allowed transition-colors"
            data-testid={testId}
        >
            <span className="text-base leading-none">{icon}</span>
            <span className="text-xs mt-0.5 whitespace-nowrap font-medium">
                {label}
            </span>
        </button>
    );
});
