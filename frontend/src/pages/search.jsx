import DiscoveryPanel from "../components/DiscoveryPanel";
import MediaCards from "./mediacards";

const sections = [{title: "Recent Searches"}, {title: "Watch Next"}];

export default function SearchPage() {
    return (
        <main>
            <DiscoveryPanel showSearch />
            <div className="content">
                <MediaCards sections={sections} />
            </div>
        </main>
    );
}
