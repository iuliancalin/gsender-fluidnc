import React from 'react';
import { FluidNCProvider } from './FluidNCContext';
import {
    FluidNCPanel,
    FluidNCSubTab,
    FLUIDNC_NAV_ITEMS,
} from './FluidNCPanel';

export { FLUIDNC_NAV_ITEMS };
export type { FluidNCSubTab };

interface FluidNCFeatureProps {
    activeSection: FluidNCSubTab;
    onSelectSection: (section: FluidNCSubTab) => void;
}

export const FluidNCFeature: React.FC<FluidNCFeatureProps> = ({
    activeSection,
    onSelectSection,
}) => {
    return (
        <FluidNCProvider>
            <FluidNCPanel
                activeSection={activeSection}
                onSelectSection={onSelectSection}
            />
        </FluidNCProvider>
    );
};

export default FluidNCFeature;
