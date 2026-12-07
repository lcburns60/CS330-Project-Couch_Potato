import DiscoveryPanel from '../components/DiscoveryPanel';
import DiscoveryResults from '../components/DiscoveryResults';
import useDiscovery from '../utils/useDiscovery';
import useLandingSections from '../utils/useLandingSections';
import MediaCards from './mediacards';
import './search.css';

const LANDING = [
    { title: 'Recent Searches' }, // Placeholder until per-user history is implemented.
    { title: 'Watch Next', path: 'movie/now_playing', type: 'movie' },
    { title: 'Top Searches', path: 'trending/all/week' }
];

export default function SearchPage() {
    const discovery = useDiscovery();
    const { sections, errors } = useLandingSections(LANDING);
    return <main>
        <DiscoveryPanel showSearch discovery={discovery} />
        <div className="content">
            <DiscoveryResults discovery={discovery} defaultContent={<>
                {errors.map(error => <p className="discovery-message" role="alert" key={error}>{error}</p>)}
                <MediaCards sections={sections} />
            </>} />
        </div>
    </main>;
}
