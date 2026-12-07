import { useState } from 'react';

import DiscoveryPanel from '../components/DiscoveryPanel';
import DiscoveryResults from '../components/DiscoveryResults';
import useDiscovery from '../utils/useDiscovery';
import useLandingSections from '../utils/useLandingSections';
import useRecentlyViewed from '../utils/useRecentlyViewed';
import MediaCards from './mediacards';
import './search.css';

const RECENT_DISPLAY_COUNT = 10;
const RECENT_LOAD_MORE_COUNT = 10;

const LANDING = [
    { title: 'Top Searches', path: 'trending/all/week' }
];

export default function SearchPage() {
    const discovery = useDiscovery();
    const { sections, errors } = useLandingSections(LANDING);

    const {
        items: recentlyViewed,
        error: recentlyViewedError,
        authenticated
    } = useRecentlyViewed();

    const [recentDisplayCount, setRecentDisplayCount] =
        useState(RECENT_DISPLAY_COUNT);

    const landingSections = [
        ...(authenticated
            ? [{
                title: 'Recently Viewed',
                items: recentlyViewed,
                displayCount: recentDisplayCount,
                showPlaceholders: false,
                onLoadMore: () => setRecentDisplayCount(
                    count => count + RECENT_LOAD_MORE_COUNT
                )
            }]
            : []),
        ...sections
    ];

    return <main>
        <DiscoveryPanel showSearch discovery={discovery} />
        <div className="content">
            <DiscoveryResults discovery={discovery} defaultContent={<>
                {recentlyViewedError &&
                    <p className="discovery-message" role="alert">
                        Recently Viewed: {recentlyViewedError}
                    </p>
                }
                {errors.map(error =>
                    <p className="discovery-message" role="alert" key={error}>
                        {error}
                    </p>
                )}
                <MediaCards sections={landingSections} />
            </>} />
        </div>
    </main>;
}