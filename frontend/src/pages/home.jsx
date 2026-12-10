/**
 * home.jsx
 *
 * Home page. Lets users browse top-rated movies, trending titles, and new
 * releases, or use discovery controls to explore and filter other titles.
 */

import DiscoveryPanel from '../components/DiscoveryPanel';
import DiscoveryResults from '../components/DiscoveryResults';
import useDiscovery from '../utils/useDiscovery';
import useLandingSections from '../utils/useLandingSections';
import MediaCards from './mediacards';
import './home.css';

const LANDING = [
    { title: 'Recommended', path: 'movie/top_rated', type: 'movie' },
    { title: 'Trending', path: 'trending/all/week' },
    { title: 'New Releases', path: 'movie/now_playing', type: 'movie' }
];

// Render discovery controls and show landing sections or discovery results.
export default function HomePage() {
    const discovery = useDiscovery();
    const { sections, errors } = useLandingSections(LANDING);
    return <main>
        <DiscoveryPanel discovery={discovery} />
        <div className="content">
            <DiscoveryResults discovery={discovery} defaultContent={<>
                {errors.map(error => <p className="discovery-message" role="alert" key={error}>{error}</p>)}
                <MediaCards sections={sections} />
            </>} />
        </div>
    </main>;
}
