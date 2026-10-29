import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

import "./home.css";

const sections = [{title: "Recommended"}, {title: "Trending"}, {title: "New Releases"}];

export default function HomePage() {
    return (
        <main>
            <DiscoveryPanel />
            <div className="content">
                <MediaCards sections={sections} />
            </div>
        </main>
    );
}
